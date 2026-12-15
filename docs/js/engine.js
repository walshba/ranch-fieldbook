// Pure roadmap operations. Items are the original objects so callers can edit
// by stable ID without losing optional fields or changing the order of the plan.
export function tasks(plan) {
  return plan.milestones.flatMap(group => group.tasks)
}

export function milestoneFor(plan, id) {
  return plan.milestones.find(group => group.tasks.some(task => task.id === id))
}

export function hours(task) {
  return task.archived || task.status === 'done' ? 0 : task.remainingHours ?? task.estimateHours
}

// Dependencies guide suggestions. A person can always start or finish work out of order.
export function blockers(plan, task) {
  const byId = new Map(tasks(plan).map(item => [item.id, item]))
  return task.dependsOn.map(id => byId.get(id)).filter(item => item && item.status !== 'done')
}

function candidates(plan) {
  return plan.milestones
    .filter(group => group.scope !== 'stretch' || plan.schedule.includeStretch)
    .flatMap(group => group.tasks)
    .filter(task => !task.archived && ['todo', 'in_progress'].includes(task.status))
}

const finishedIds = plan => new Set(tasks(plan).filter(t => t.status === 'done').map(t => t.id))

export function ready(plan) {
  const done = finishedIds(plan)
  return candidates(plan).filter(task => task.dependsOn.every(id => done.has(id)))
}

// Simulate each finish only for the next suggestion. Never write to the
// roadmap, even for zero-hour goals. A manually blocked task stays on hold.
export function sessionGoals(plan, available) {
  if (!Number.isFinite(available) || available <= 0) return []
  const done = finishedIds(plan)
  const included = new Set()
  const goals = []
  let used = 0
  const choices = candidates(plan).filter(t => hours(t) <= available)
  while (goals.length < choices.length) {
    let next, priority = -1
    for (const t of choices) {
      if (included.has(t.id) || clean(used + hours(t)) > available) continue
      if (!t.dependsOn.every(id => done.has(id) || included.has(id))) continue
      // Follow the current task, then the work this session unlocks.
      // Keep roadmap order for ties, including independent branches.
      const rank = t.id === plan.project.nextTaskId ? 2 : t.dependsOn.some(id => included.has(id)) ? 1 : 0
      if (rank > priority) {
        next = t
        priority = rank
        if (rank === 2) break
      }
    }
    if (!next) break
    goals.push(next)
    included.add(next.id)
    used = clean(used + hours(next))
  }
  return goals
}

export function suggest(plan) {
  const eligible = ready(plan)
  return eligible.find(task => task.id === plan.project.nextTaskId) ?? eligible[0] ?? null
}

export function localDate() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

// Remove floating point noise before rounding up (e.g. 0.1 + 0.2).
const clean = value => Number(value.toPrecision(15))
const roundUp = value => Math.ceil(clean(value))

export function forecast(plan, today = localDate()) {
  const { hoursPerWeek, targetWeeks, contingencyPercent, startDate, includeStretch } = plan.schedule
  // Date-only ISO strings both parse at UTC midnight. The difference counts
  // calendar days even across daylight-saving transitions in the user's zone.
  const elapsedDays = startDate ? Math.max(0, (Date.parse(today) - Date.parse(startDate)) / 86400000) : 0
  const elapsedWeeks = elapsedDays / 7
  const cost = work => roundUp(work * (1 + contingencyPercent / 100))
  const duration = budget => roundUp(budget / hoursPerWeek)

  const checkpoints = []
  let work = 0
  for (const group of plan.milestones) {
    if (group.scope !== 'release' && !(group.scope === 'stretch' && includeStretch)) continue
    const groupWork = clean(group.tasks.reduce((sum, task) => sum + hours(task), 0))
    work = clean(work + groupWork)
    // Recompute from cumulative unadjusted hours. Never add rounded budgets.
    const budget = cost(work)
    checkpoints.push({ id: group.id, work: groupWork, budget, weeks: duration(budget) })
  }

  const budget = cost(work)
  function windowFor(weeks) {
    const remainingWeeks = Math.max(0, weeks * 7 - elapsedDays) / 7
    const capacity = clean(remainingWeeks * hoursPerWeek)
    // null signals that the deadline passed while work remains.
    let neededPerWeek = null
    if (budget === 0) neededPerWeek = 0
    else if (remainingWeeks) neededPerWeek = roundUp(10 * budget / remainingWeeks) / 10
    return { weeks, remainingWeeks, capacity, balance: clean(capacity - budget), neededPerWeek }
  }
  const { capacity, balance, remainingWeeks } = windowFor(targetWeeks)
  return {
    work, budget, capacity, balance, weeks: duration(budget), elapsedWeeks, remainingWeeks,
    checkpoints, windows: [13, 17, 22].map(windowFor)
  }
}

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const isText = value => typeof value === 'string'
const isLabel = value => isText(value) && value.trim() !== ''
const isId = value => isText(value) && /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(value)
const isList = value => Array.isArray(value) && value.every(isLabel)
const isHours = value => Number.isFinite(value) && value >= 0
const isCount = value => Number.isSafeInteger(value) && value >= 0

function isDate(value) {
  if (!isText(value) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

// An explicit stack handles long dependency chains in imported files. Report
// the actual cycle so the owner knows which links to inspect.
function findCycle(graph) {
  const finished = new Set()
  for (const root of graph.keys()) {
    if (finished.has(root)) continue
    const path = new Set()
    const stack = [{ id: root, next: 0 }]
    while (stack.length) {
      const current = stack.at(-1)
      path.add(current.id)
      const next = graph.get(current.id)?.[current.next++]
      if (next === undefined) {
        path.delete(current.id)
        finished.add(current.id)
        stack.pop()
      } else if (path.has(next)) {
        const chain = [...path]
        return chain.slice(chain.indexOf(next)).concat(next)
      } else if (!finished.has(next)) {
        stack.push({ id: next, next: 0 })
      }
    }
  }
}

// Check before replacing a valid draft. Unknown properties pass through
// untouched, enabling round trips of project-specific optional metadata.
export function validate(plan) {
  if (!isObject(plan)) return ['Expected a roadmap object.']
  const errors = []
  const check = (ok, error) => { if (!ok) errors.push(error) }
  const textFields = (value, name, fields) => {
    for (const field of fields) check(isText(value[field]), `${name}.${field} must be text.`)
  }
  function records(list, label, ids = new Set()) {
    if (!Array.isArray(list)) {
      errors.push(`${label} must be a list.`)
      return []
    }
    return list.filter((item, index) => {
      if (!isObject(item)) {
        errors.push(`${label} entry ${index + 1} must be an object.`)
        return false
      }
      if (!isId(item.id)) {
        errors.push(`${label} entry ${index + 1} needs a valid ID.`)
        return false
      }
      check(!ids.has(item.id), `Duplicate ID "${item.id}" in ${label}.`)
      ids.add(item.id)
      return true
    })
  }

  check(plan.schemaVersion === 1, 'Unsupported schemaVersion. Expected version 1.')
  for (const field of ['project', 'schedule', 'world']) {
    check(isObject(plan[field]), `${field} must be an object.`)
  }
  if (errors.length) return errors

  const { project, schedule, world } = plan
  check(isLabel(project.plannerTitle), 'Enter a planner title.')
  textFields(project, 'project', ['workingTitle', 'engine', 'goal', 'buildStatus', 'releaseGoal'])
  for (const key of ['notes', 'source', 'focus', 'sessionRule']) {
    if (key in project) textFields(project, 'project', [key])
  }
  check(isList(project.loop), 'project.loop must be a list of steps.')
  check(isList(project.laterIdeas), 'project.laterIdeas must be a list of ideas.')

  check(schedule.startDate == null || isDate(schedule.startDate), 'Use a valid YYYY-MM-DD start date or null.')
  check(isCount(schedule.targetWeeks) && schedule.targetWeeks > 0, 'targetWeeks must be a positive whole number.')
  check(Number.isFinite(schedule.hoursPerWeek) && schedule.hoursPerWeek > 0, 'hoursPerWeek must be greater than zero.')
  check(isHours(schedule.contingencyPercent), 'contingencyPercent must be a finite, nonnegative number.')
  check(typeof schedule.includeStretch === 'boolean', 'includeStretch must be true or false.')

  for (const decision of records(plan.decisions, 'decisions')) {
    textFields(decision, decision.id, ['topic', 'context', 'resolution'])
    check(['open', 'resolved'].includes(decision.status), `${decision.id} must be open or resolved.`)
  }

  check(isLabel(world.hub), 'world.hub needs a name.')
  textFields(world, 'world', ['rosterAssumption', 'expansion'])
  const layout = world.plotLayout
  check(isObject(layout) && ['tilesPerSide', 'totalSites', 'garden', 'habitat', 'workshop', 'empty']
    .every(key => isCount(layout[key])), 'world.plotLayout needs whole numbers for all plot counts.')
  const biomeIds = new Set()
  const places = new Set([world.hub])
  for (const biome of records(world.biomes, 'world.biomes', biomeIds)) {
    check(isLabel(biome.name) && !places.has(biome.name), `${biome.id} needs a unique biome name.`)
    places.add(biome.name)
    textFields(biome, biome.id, ['direction'])
    check(isCount(biome.baseSpecies) && isCount(biome.stretchSpecies) && biome.stretchSpecies >= biome.baseSpecies,
      `${biome.id} needs whole species counts with stretch at least equal to base.`)
  }
  const isRoute = route => isList(route) && route.length >= 2 && route[0] === world.hub
    && route.every(place => places.has(place)) && new Set(route).size === route.length
  check(Array.isArray(world.routes) && world.routes.length > 0 && world.routes.every(isRoute),
    'world.routes must contain paths from the hub through named locations.')

  const taskIds = new Set()
  const graph = new Map()
  const groups = records(plan.milestones, 'milestones')
  check(groups.some(group => group.scope === 'release'), 'Include at least one release checkpoint.')
  for (const group of groups) {
    check(isLabel(group.title), `${group.id} needs a checkpoint title.`)
    textFields(group, group.id, ['goal'])
    check(['foundation', 'release', 'stretch'].includes(group.scope), `Unknown scope for ${group.id}.`)
    for (const task of records(group.tasks, `${group.id} tasks`, taskIds)) {
      const { id, dependsOn } = task
      check(isLabel(task.title) && isLabel(task.area), `${id} needs a task title and area.`)
      check(['todo', 'in_progress', 'verify', 'blocked', 'done'].includes(task.status), `Unknown task status for ${id}.`)
      textFields(task, id, ['notes', 'playtest'])
      for (const key of ['outcome', 'speciesName', 'workflow']) {
        if (key in task) textFields(task, id, [key])
      }
      check(task.completedOn == null || isDate(task.completedOn), `${id} needs a valid YYYY-MM-DD completion date.`)
      for (const key of ['estimateHours', 'actualHours', 'remainingHours', 'estimateAtCompletion']) {
        if (key === 'estimateHours' || task[key] != null) {
          check(isHours(task[key]), `${id}.${key} must be a finite, nonnegative number.`)
        }
      }
      check(isList(task.inputFiles), `${id}.inputFiles must be a list of file names.`)
      check(!('archived' in task) || typeof task.archived === 'boolean', `${id}.archived must be true or false.`)
      check(!('speciesBiome' in task) || biomeIds.has(task.speciesBiome), `${id} references an unknown biome.`)
      if ('checklist' in task) {
        const isStep = step => isObject(step) && isLabel(step.text) && typeof step.checked === 'boolean'
        check(Array.isArray(task.checklist) && task.checklist.every(isStep),
          `${id}.checklist needs steps with text and a checked flag.`)
      }
      if (Array.isArray(dependsOn) && dependsOn.every(isId)) {
        check(new Set(dependsOn).size === dependsOn.length, `${id} repeats a dependency.`)
        graph.set(id, dependsOn)
      } else {
        errors.push(`${id}.dependsOn must be a list of task IDs.`)
      }
    }
  }
  check(project.nextTaskId == null || taskIds.has(project.nextTaskId), 'project.nextTaskId references an unknown task.')
  for (const [id, dependencies] of graph) {
    for (const ref of dependencies) check(taskIds.has(ref), `${id} depends on missing task "${ref}".`)
  }
  const cycle = findCycle(graph)
  if (cycle) errors.push(`Dependency cycle: ${cycle.join(' → ')}.`)

  if ('board' in plan) {
    for (const card of records(plan.board, 'board')) {
      const key = 'Board card ' + card.id
      textFields(card,key,['text','title'])
      check(['gold','mint','blue','lilac','peach'].includes(card.color), key + ' has an unknown color.')
      check([card.x,card.y].every(v => isCount(v) && v <= 100000), key + ' has an invalid position.')
      check(card.taskId == null || isId(card.taskId), key + ' has an invalid task link.')
      check(card.url == null || isText(card.url) && /^https?:\/\/[^\s<>]+$/i.test(card.url), key + ' needs an http or https link.')
      check(card.image == null || isText(card.image) && /^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/]+={0,2}$/.test(card.image),
        key + ' needs a PNG, JPEG or WebP image.')
    }
  }

  if ('species' in world) {
    for (const species of records(world.species, 'world.species')) {
      check(biomeIds.has(species.biomeId), `${species.id} references an unknown biome.`)
      check(isText(species.name) && typeof species.audited === 'boolean', `${species.id} needs a name field and an audit flag.`)
      check(species.taskId == null || taskIds.has(species.taskId), `${species.id} references an unknown task.`)
    }
  }
  return errors
}
