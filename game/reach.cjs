// Legal points for positional actions (movement, deployment, placement).
// Shared by the HTTP /reach endpoint and the headless bot.
const engine = require("./engine.cjs");
const geometry = require("./geometry.cjs");
const combat = require("./combat.cjs");
const { deployable, movement, within, gridStep } = geometry;

function reachPoints(state, side, type, query = {}) {
  const actions = state && engine.view(state, side).actions[side];
  const allowed = actions?.find((option) => option.type === type);
  const fighter =
    (type === "place-construct" ? allowed?.reference : allowed?.model) ||
    state?.fighters.find(
      (f) =>
        f.id ===
        (type === "deploy" ? query.fighter : allowed?.mover || state.active),
    );
  const power =
    type === "power" &&
    allowed?.powers.find(
      (p) => p.value === query.value && ["place", "advance"].includes(p.mode),
    );
  const drop =
    type === "drop-objective" &&
    allowed &&
    state.objectives.find((o) => o.id === allowed.objective);
  const positioned =
    ["displace", "transform", "spawn-drones", "place-construct"].includes(
      type,
    ) && ["place", "advance"].includes(allowed?.mode);
  if (
    !allowed ||
    (!drop && !fighter) ||
    (!["advance", "climb", "deploy", "bonus-move", "granted-move"].includes(
      type,
    ) &&
      !power &&
      !drop &&
      !positioned) ||
    (type === "deploy" && !allowed.fighters.includes(fighter.id))
  )
    return null;
  let move = null;
  let check;
  if (type === "deploy") {
    check = (point) =>
      deployable(
        point,
        state.deployment[side],
        fighter,
        state.fighters,
        state.terrain,
      );
  } else if (drop) {
    check = (point) =>
      within(allowed.origin, { ...point, radius: drop.radius }, 2);
  } else if (power) {
    check = (point) =>
      combat.powerDestination(fighter, power, point, state, geometry);
  } else if (type === "place-construct") {
    check = (point) =>
      geometry.metalConstruct(
        point,
        allowed.reference,
        state.fighters,
        state.terrain,
      );
  } else if (positioned && allowed.mode === "place") {
    check = (point) =>
      within(
        allowed.reference,
        { ...point, radius: fighter.radius },
        allowed.range,
      ) && geometry.fits(point, fighter, state.fighters, state.terrain);
  } else {
    const mode =
      type === "climb" || (type === "granted-move" && query.value === "climb")
        ? "climb"
        : "advance";
    move = movement(
      combat.movementModel({
        ...fighter,
        ...(allowed.speed && { speed: allowed.speed }),
        ...(allowed.climbsOnAdvance && { climbsOnAdvance: true }),
      }),
      mode,
      state.fighters,
      state.terrain,
    );
    check = allowed.direction
      ? (point) =>
          geometry.allowedAngle(
            fighter,
            allowed.reference,
            allowed.direction,
            (Math.atan2(point.y - fighter.y, point.x - fighter.x) * 180) /
              Math.PI,
          ) && move.route(point)
      : move.route;
  }
  const points = [];
  for (let y = 0; y <= 36; y += gridStep) {
    if (move && Math.abs(y - fighter.y) > move.maximum) continue;
    for (let x = 0; x <= 36; x += gridStep) {
      if ((!move || Math.abs(x - fighter.x) <= move.maximum) && check({ x, y }))
        points.push([x, y]);
    }
  }
  return points;
}

module.exports = { reachPoints };
