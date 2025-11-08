"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { MutableRefObject } from "react";

type FighterId = "naruto" | "sasuke" | "sakura";
type PlayerSlot = "p1" | "p2";
type PlayerAction = "left" | "right" | "jump" | "attack" | "special";
type InstantAction = Extract<PlayerAction, "jump" | "attack" | "special">;

interface FighterTechnique {
  name: string;
  description: string;
  cooldown: number;
  energyCost: number;
  damage: number;
  type: "projectile" | "dash" | "aoe";
}

interface FighterDefinition {
  id: FighterId;
  name: string;
  title: string;
  description: string;
  colors: {
    primary: string;
    secondary: string;
    aura: string;
  };
  stats: {
    maxHealth: number;
    attackDamage: number;
    attackRange: number;
    attackCooldown: number;
    speed: number;
    jumpStrength: number;
    chakraRegen: number;
    special: FighterTechnique;
  };
}

interface PlayerHeldState {
  left: boolean;
  right: boolean;
  jump: boolean;
  attack: boolean;
  special: boolean;
}

interface PlayerInputState {
  held: PlayerHeldState;
  justPressed: Set<InstantAction>;
}

interface PlayerState {
  slot: PlayerSlot;
  fighter: FighterDefinition;
  width: number;
  height: number;
  position: { x: number; y: number };
  velocity: { x: number; y: number };
  facing: 1 | -1;
  onGround: boolean;
  health: number;
  energy: number;
  cooldowns: {
    attack: number;
    special: number;
  };
  hurtTimer: number;
  specialState: SpecialState | null;
}

interface Hitbox {
  owner: PlayerSlot;
  x: number;
  y: number;
  width: number;
  height: number;
  damage: number;
  knockbackX: number;
  knockbackY: number;
  ttl: number;
  color: string;
  speedX?: number;
  speedY?: number;
  rotationSpeed?: number;
  rotation?: number;
  fading?: boolean;
  kind: "melee" | "projectile" | "aoe" | "dash";
  hitTargets: Set<PlayerSlot>;
}

type SpecialState = {
  type: "dash";
  duration: number;
  elapsed: number;
  speed: number;
};

interface GameState {
  players: Record<PlayerSlot, PlayerState>;
  hitboxes: Hitbox[];
  timer: number;
  winner: PlayerSlot | null;
}

const STAGE_WIDTH = 960;
const STAGE_HEIGHT = 540;
const GROUND_Y = 460;
const GRAVITY = 2200;
const ROUND_TIME = 99;

const FIGHTERS: Record<FighterId, FighterDefinition> = {
  naruto: {
    id: "naruto",
    name: "Наруто",
    title: "Наследник Хокаге",
    description:
      "Давит напором и неутомимой чакрой. Расенган — мощный энергетический снаряд, пробивающий защиту.",
    colors: {
      primary: "#f5b002",
      secondary: "#1b52d1",
      aura: "#ffec6e",
    },
    stats: {
      maxHealth: 110,
      attackDamage: 12,
      attackRange: 86,
      attackCooldown: 0.45,
      speed: 320,
      jumpStrength: 900,
      chakraRegen: 12,
      special: {
        name: "Расенган",
        description:
          "Сгусток вращающейся чакры летит вперёд, нанося серьёзный урон и отбрасывая противника.",
        cooldown: 4,
        energyCost: 35,
        damage: 26,
        type: "projectile",
      },
    },
  },
  sasuke: {
    id: "sasuke",
    name: "Саске",
    title: "Последний Учиха",
    description:
      "Точный и стремительный. Чидори превращает его в молниеносный клинок, пронзающий оборону врага.",
    colors: {
      primary: "#5146b4",
      secondary: "#171c42",
      aura: "#9aa3ff",
    },
    stats: {
      maxHealth: 100,
      attackDamage: 14,
      attackRange: 80,
      attackCooldown: 0.4,
      speed: 340,
      jumpStrength: 880,
      chakraRegen: 10,
      special: {
        name: "Чидори",
        description:
          "Саске прорывается вперёд электрическим рывком, нанося сокрушительный удар в ближнем бою.",
        cooldown: 4.5,
        energyCost: 32,
        damage: 32,
        type: "dash",
      },
    },
  },
  sakura: {
    id: "sakura",
    name: "Сакура",
    title: "Алый Цветок",
    description:
      "Суперсила и точные удары. Цветочный удар создаёт шоковую волну, разрушающую всё вокруг.",
    colors: {
      primary: "#ff6ea8",
      secondary: "#a81256",
      aura: "#ffd0e3",
    },
    stats: {
      maxHealth: 120,
      attackDamage: 13,
      attackRange: 78,
      attackCooldown: 0.5,
      speed: 300,
      jumpStrength: 820,
      chakraRegen: 11,
      special: {
        name: "Цветочный удар",
        description:
          "Сакура ударяет землю, создавая конус разрушительной чакры, который подбрасывает соперника.",
        cooldown: 5,
        energyCost: 38,
        damage: 28,
        type: "aoe",
      },
    },
  },
};

const KEY_BINDINGS: Record<
  string,
  { slot: PlayerSlot; action: PlayerAction }
> = {
  KeyA: { slot: "p1", action: "left" },
  KeyD: { slot: "p1", action: "right" },
  KeyW: { slot: "p1", action: "jump" },
  KeyF: { slot: "p1", action: "attack" },
  KeyG: { slot: "p1", action: "special" },

  ArrowLeft: { slot: "p2", action: "left" },
  ArrowRight: { slot: "p2", action: "right" },
  ArrowUp: { slot: "p2", action: "jump" },
  KeyL: { slot: "p2", action: "attack" },
  KeyK: { slot: "p2", action: "special" },
};

const createHeldState = (): PlayerHeldState => ({
  left: false,
  right: false,
  jump: false,
  attack: false,
  special: false,
});

const createInputState = (): PlayerInputState => ({
  held: createHeldState(),
  justPressed: new Set<InstantAction>(),
});

const createPlayer = (slot: PlayerSlot, fighter: FighterDefinition): PlayerState => {
  const isP1 = slot === "p1";
  return {
    slot,
    fighter,
    width: 66,
    height: 128,
    position: {
      x: isP1 ? 140 : STAGE_WIDTH - 206,
      y: GROUND_Y - 128,
    },
    velocity: { x: 0, y: 0 },
    facing: isP1 ? 1 : -1,
    onGround: true,
    health: fighter.stats.maxHealth,
    energy: 60,
    cooldowns: {
      attack: 0,
      special: 0,
    },
    hurtTimer: 0,
    specialState: null,
  };
};

const createGameState = (
  p1: FighterDefinition,
  p2: FighterDefinition,
): GameState => ({
  players: {
    p1: createPlayer("p1", p1),
    p2: createPlayer("p2", p2),
  },
  hitboxes: [],
  timer: ROUND_TIME,
  winner: null,
});

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

const rectsOverlap = (
  a: Pick<Hitbox, "x" | "y" | "width" | "height">,
  b: { position: { x: number; y: number }; width: number; height: number },
) => {
  return (
    a.x < b.position.x + b.width &&
    a.x + a.width > b.position.x &&
    a.y < b.position.y + b.height &&
    a.y + a.height > b.position.y
  );
};

const updatePlayerMovement = (
  player: PlayerState,
  opponent: PlayerState,
  inputs: PlayerInputState,
  dt: number,
) => {
  const { fighter } = player;
  const moveAcceleration = fighter.stats.speed;

  player.cooldowns.attack = Math.max(0, player.cooldowns.attack - dt);
  player.cooldowns.special = Math.max(0, player.cooldowns.special - dt);
  player.hurtTimer = Math.max(0, player.hurtTimer - dt);

  player.energy = clamp(
    player.energy + fighter.stats.chakraRegen * dt,
    0,
    100,
  );

  if (player.specialState?.type === "dash") {
    player.specialState.elapsed += dt;
    if (player.specialState.elapsed >= player.specialState.duration) {
      player.specialState = null;
      player.velocity.x = 0;
    } else {
      player.velocity.x = player.specialState.speed * player.facing;
    }
  } else {
    let moveDir = 0;
    if (inputs.held.left) moveDir -= 1;
    if (inputs.held.right) moveDir += 1;
    player.velocity.x = moveDir * moveAcceleration;
  }

  if (inputs.justPressed.has("jump") && player.onGround) {
    player.velocity.y = -fighter.stats.jumpStrength;
    player.onGround = false;
  }

  player.velocity.y += GRAVITY * dt;

  player.position.x += player.velocity.x * dt;
  player.position.y += player.velocity.y * dt;

  player.position.x = clamp(
    player.position.x,
    40,
    STAGE_WIDTH - player.width - 40,
  );

  if (player.position.y + player.height >= GROUND_Y) {
    player.position.y = GROUND_Y - player.height;
    player.velocity.y = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }

  player.facing = opponent.position.x >= player.position.x ? 1 : -1;
};

const createHitbox = (overrides: Partial<Hitbox> & Pick<Hitbox, "owner">): Hitbox => ({
  owner: overrides.owner,
  x: overrides.x ?? 0,
  y: overrides.y ?? 0,
  width: overrides.width ?? 60,
  height: overrides.height ?? 60,
  damage: overrides.damage ?? 10,
  knockbackX: overrides.knockbackX ?? 0,
  knockbackY: overrides.knockbackY ?? 0,
  ttl: overrides.ttl ?? 0.2,
  color: overrides.color ?? "#ffffff",
  speedX: overrides.speedX,
  speedY: overrides.speedY,
  rotationSpeed: overrides.rotationSpeed,
  rotation: overrides.rotation ?? 0,
  fading: overrides.fading ?? false,
  kind: overrides.kind ?? "melee",
  hitTargets: new Set<PlayerSlot>(),
});

const spawnBasicAttack = (player: PlayerState, state: GameState) => {
  const { fighter } = player;
  const reach = fighter.stats.attackRange;
  const height = 72;
  const width = reach;
  const hitbox = createHitbox({
    owner: player.slot,
    width,
    height,
    x:
      player.facing === 1
        ? player.position.x + player.width - 12
        : player.position.x - width + 12,
    y: player.position.y + player.height - height - 18,
    damage: fighter.stats.attackDamage,
    knockbackX: 200 * player.facing,
    knockbackY: -220,
    ttl: 0.16,
    color: player.fighter.colors.aura,
    fading: true,
    kind: "melee",
  });
  state.hitboxes.push(hitbox);
  player.cooldowns.attack = fighter.stats.attackCooldown;
  player.energy = clamp(player.energy - 8, 0, 100);
};

const spawnRasengan = (player: PlayerState, state: GameState) => {
  const { fighter } = player;
  const hitbox = createHitbox({
    owner: player.slot,
    width: 42,
    height: 42,
    x:
      player.facing === 1
        ? player.position.x + player.width - 10
        : player.position.x - 32,
    y: player.position.y + player.height / 2 - 20,
    damage: fighter.stats.special.damage,
    knockbackX: 360 * player.facing,
    knockbackY: -260,
    ttl: 1.2,
    color: "#4dc7ff",
    speedX: 520 * player.facing,
    kind: "projectile",
    rotationSpeed: 8,
  });
  state.hitboxes.push(hitbox);
  player.cooldowns.special = fighter.stats.special.cooldown;
  player.energy = clamp(player.energy - fighter.stats.special.energyCost, 0, 100);
};

const spawnChidori = (player: PlayerState, opponent: PlayerState, state: GameState) => {
  const { fighter } = player;
  player.specialState = {
    type: "dash",
    duration: 0.5,
    elapsed: 0,
    speed: 680,
  };
  const hitbox = createHitbox({
    owner: player.slot,
    width: player.width + 20,
    height: player.height - 20,
    x: player.position.x - 10,
    y: player.position.y + 10,
    damage: fighter.stats.special.damage,
    knockbackX: 440 * player.facing,
    knockbackY: -180,
    ttl: 0.5,
    color: "#9fb4ff",
    kind: "dash",
  });
  state.hitboxes.push(hitbox);
  player.cooldowns.special = fighter.stats.special.cooldown;
  player.energy = clamp(player.energy - fighter.stats.special.energyCost, 0, 100);
  if (opponent.onGround) {
    opponent.onGround = false;
  }
};

const spawnSakuraImpact = (player: PlayerState, state: GameState) => {
  const { fighter } = player;
  const width = 200;
  const height = 150;
  const hitbox = createHitbox({
    owner: player.slot,
    width,
    height,
    x:
      player.facing === 1
        ? player.position.x + player.width - 30
        : player.position.x - width + 30,
    y: player.position.y + player.height - height,
    damage: fighter.stats.special.damage,
    knockbackX: 280 * player.facing,
    knockbackY: -360,
    ttl: 0.28,
    color: "#ffc3de",
    kind: "aoe",
  });
  state.hitboxes.push(hitbox);
  player.cooldowns.special = fighter.stats.special.cooldown;
  player.energy = clamp(player.energy - fighter.stats.special.energyCost, 0, 100);
};

const tryTriggerSpecial = (
  player: PlayerState,
  opponent: PlayerState,
  state: GameState,
) => {
  const { special } = player.fighter.stats;
  if (player.cooldowns.special > 0 || player.energy < special.energyCost) {
    return;
  }

  switch (special.type) {
    case "projectile":
      spawnRasengan(player, state);
      break;
    case "dash":
      spawnChidori(player, opponent, state);
      break;
    case "aoe":
      spawnSakuraImpact(player, state);
      break;
  }
};

const updateHitboxes = (state: GameState, dt: number) => {
  for (const hitbox of state.hitboxes) {
    hitbox.ttl -= dt;
    if (hitbox.speedX) {
      hitbox.x += hitbox.speedX * dt;
    }
    if (hitbox.speedY) {
      hitbox.y += hitbox.speedY * dt;
    }
    if (hitbox.rotationSpeed) {
      hitbox.rotation = (hitbox.rotation ?? 0) + hitbox.rotationSpeed * dt;
    }
  }
  state.hitboxes = state.hitboxes.filter((hitbox) => hitbox.ttl > 0);
};

const handleHitCollisions = (state: GameState) => {
  const { p1, p2 } = state.players;
  for (const hitbox of state.hitboxes) {
    const target = hitbox.owner === "p1" ? p2 : p1;

    if (hitbox.hitTargets.has(target.slot)) {
      continue;
    }

    if (!rectsOverlap(hitbox, target)) {
      continue;
    }

    hitbox.hitTargets.add(target.slot);
    target.health = clamp(target.health - hitbox.damage, 0, target.fighter.stats.maxHealth);
    target.velocity.x += hitbox.knockbackX;
    target.velocity.y += hitbox.knockbackY;
    target.hurtTimer = 0.2;

    if (hitbox.kind === "projectile") {
      hitbox.ttl = 0;
    }
  }
};

const applyRoundTimer = (state: GameState, dt: number) => {
  state.timer = Math.max(0, state.timer - dt);
  if (state.timer <= 0 && !state.winner) {
    const healthP1 = state.players.p1.health;
    const healthP2 = state.players.p2.health;
    if (healthP1 === healthP2) {
      state.winner = "p1";
    } else {
      state.winner = healthP1 > healthP2 ? "p1" : "p2";
    }
  }
};

const checkVictory = (state: GameState) => {
  if (state.winner) return;
  const { p1, p2 } = state.players;
  if (p1.health <= 0 && p2.health <= 0) {
    state.winner = "p1";
  } else if (p1.health <= 0) {
    state.winner = "p2";
  } else if (p2.health <= 0) {
    state.winner = "p1";
  }
};

const drawStage = (ctx: CanvasRenderingContext2D) => {
  const grad = ctx.createLinearGradient(0, 0, 0, STAGE_HEIGHT);
  grad.addColorStop(0, "#1c1f3a");
  grad.addColorStop(1, "#06070d");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

  const sunGrad = ctx.createRadialGradient(
    STAGE_WIDTH / 2,
    80,
    10,
    STAGE_WIDTH / 2,
    80,
    220,
  );
  sunGrad.addColorStop(0, "rgba(255, 230, 120, 0.9)");
  sunGrad.addColorStop(1, "rgba(255, 230, 120, 0)");
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(STAGE_WIDTH / 2, 80, 200, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#262940";
  ctx.fillRect(0, GROUND_Y + 20, STAGE_WIDTH, STAGE_HEIGHT - GROUND_Y - 20);

  ctx.fillStyle = "#11121d";
  ctx.fillRect(0, GROUND_Y, STAGE_WIDTH, 12);
};

const drawPlayer = (
  ctx: CanvasRenderingContext2D,
  player: PlayerState,
) => {
  ctx.save();
  const { colors } = player.fighter;
  const bodyX = player.position.x;
  const bodyY = player.position.y;

  if (player.hurtTimer > 0) {
    ctx.globalAlpha = 0.6 + Math.sin(player.hurtTimer * 40) * 0.2;
  }

  ctx.fillStyle = colors.secondary;
  ctx.fillRect(bodyX, bodyY + 20, player.width, player.height - 20);

  ctx.fillStyle = colors.primary;
  ctx.fillRect(bodyX + 8, bodyY + 30, player.width - 16, player.height - 40);

  ctx.fillStyle = "#f8d9b2";
  ctx.fillRect(bodyX + player.width / 2 - 18, bodyY - 22, 36, 42);

  ctx.fillStyle = colors.secondary;
  ctx.beginPath();
  ctx.roundRect(bodyX + player.width / 2 - 24, bodyY - 32, 48, 20, 6);
  ctx.fill();

  ctx.fillStyle = colors.aura;
  ctx.globalAlpha = 0.12;
  ctx.fillRect(
    bodyX - 18,
    bodyY + 6,
    player.width + 36,
    player.height + 30,
  );
  ctx.globalAlpha = 1;

  if (player.specialState?.type === "dash") {
    const auraGradient = ctx.createRadialGradient(
      bodyX + player.width / 2,
      bodyY + player.height / 2,
      10,
      bodyX + player.width / 2,
      bodyY + player.height / 2,
      90,
    );
    auraGradient.addColorStop(0, "rgba(158, 170, 255, 0.6)");
    auraGradient.addColorStop(1, "rgba(158, 170, 255, 0)");
    ctx.fillStyle = auraGradient;
    ctx.beginPath();
    ctx.arc(
      bodyX + player.width / 2,
      bodyY + player.height / 2,
      90,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }

  ctx.restore();
};

const drawHitboxes = (
  ctx: CanvasRenderingContext2D,
  hitboxes: Hitbox[],
) => {
  hitboxes.forEach((hitbox) => {
    ctx.save();
    const centerX = hitbox.x + hitbox.width / 2;
    const centerY = hitbox.y + hitbox.height / 2;
    if (hitbox.rotation) {
      ctx.translate(centerX, centerY);
      ctx.rotate(hitbox.rotation);
      ctx.translate(-centerX, -centerY);
    }
    const alpha = hitbox.fading ? clamp(hitbox.ttl * 5, 0, 1) : 0.9;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = hitbox.color;
    ctx.filter = "blur(2px)";
    ctx.fillRect(hitbox.x, hitbox.y, hitbox.width, hitbox.height);
    ctx.filter = "none";

    ctx.globalAlpha = alpha * 0.5;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.strokeRect(hitbox.x, hitbox.y, hitbox.width, hitbox.height);
    ctx.restore();
  });
};

const drawHud = (
  ctx: CanvasRenderingContext2D,
  state: GameState,
) => {
  const barWidth = 320;
  const barHeight = 18;

  const drawBar = (
    baseX: number,
    baseY: number,
    value: number,
    maxValue: number,
    colors: { fill: string; back: string },
  ) => {
    ctx.fillStyle = colors.back;
    ctx.fillRect(baseX, baseY, barWidth, barHeight);
    ctx.fillStyle = colors.fill;
    const ratio = value / maxValue;
    ctx.fillRect(baseX, baseY, barWidth * ratio, barHeight);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
    ctx.strokeRect(baseX, baseY, barWidth, barHeight);
  };

  ctx.font = "16px 'Segoe UI', sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "top";

  const { p1, p2 } = state.players;

  drawBar(40, 26, p1.health, p1.fighter.stats.maxHealth, {
    fill: p1.fighter.colors.aura,
    back: "rgba(255,255,255,0.12)",
  });
  drawBar(
    STAGE_WIDTH - barWidth - 40,
    26,
    p2.health,
    p2.fighter.stats.maxHealth,
    { fill: p2.fighter.colors.aura, back: "rgba(255,255,255,0.12)" },
  );

  ctx.fillStyle = "#f5f5f5";
  ctx.fillText(p1.fighter.name, 40, 6);
  const textWidth = ctx.measureText(p2.fighter.name).width;
  ctx.fillText(p2.fighter.name, STAGE_WIDTH - 40 - textWidth, 6);

  drawBar(40, 50, p1.energy, 100, {
    fill: "rgba(79, 193, 255, 0.9)",
    back: "rgba(255,255,255,0.08)",
  });
  drawBar(
    STAGE_WIDTH - barWidth - 40,
    50,
    p2.energy,
    100,
    { fill: "rgba(255, 143, 206, 0.9)", back: "rgba(255,255,255,0.08)" },
  );

  ctx.fillStyle = "#f7f7f7";
  ctx.font = "24px 'Segoe UI', sans-serif";
  const timer = Math.ceil(state.timer);
  ctx.fillText(timer.toString().padStart(2, "0"), STAGE_WIDTH / 2 - 12, 12);
};

function GameCanvas({
  stateRef,
  phase,
  selection,
  onFinish,
}: {
  stateRef: MutableRefObject<GameState | null>;
  phase: "select" | "fight" | "gameover";
  selection: { p1: FighterId | null; p2: FighterId | null };
  onFinish: (winner: PlayerSlot) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const inputsRef = useRef<{
    p1: PlayerInputState;
    p2: PlayerInputState;
  }>({ p1: createInputState(), p2: createInputState() });

  const pullJustPressed = () => {
    const snapshot = {
      p1: new Set(inputsRef.current.p1.justPressed),
      p2: new Set(inputsRef.current.p2.justPressed),
    };
    inputsRef.current.p1.justPressed.clear();
    inputsRef.current.p2.justPressed.clear();
    return snapshot;
  };

  useEffect(() => {
    if (phase !== "fight") {
      inputsRef.current = { p1: createInputState(), p2: createInputState() };
    }
  }, [phase]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const binding = KEY_BINDINGS[event.code];
      if (!binding || phase !== "fight") return;
      const input = inputsRef.current[binding.slot];
      const alreadyHeld = input.held[binding.action];
      input.held[binding.action] = true;
      if (
        !alreadyHeld &&
        (binding.action === "jump" ||
          binding.action === "attack" ||
          binding.action === "special")
      ) {
        input.justPressed.add(binding.action);
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      const binding = KEY_BINDINGS[event.code];
      if (!binding) return;
      inputsRef.current[binding.slot].held[binding.action] = false;
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [phase]);

  useEffect(() => {
    if (phase !== "fight" || !selection.p1 || !selection.p2) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    canvas.width = STAGE_WIDTH;
    canvas.height = STAGE_HEIGHT;

    const state = createGameState(
      FIGHTERS[selection.p1],
      FIGHTERS[selection.p2],
    );
    stateRef.current = state;

    let last = performance.now();
    let frameId = 0;
    let active = true;

    const loop = (time: number) => {
      if (!active) return;
      const dt = clamp((time - last) / 1000, 0, 1 / 30);
      last = time;

      const currentState = stateRef.current;
      if (!currentState) return;

      const snapshots = pullJustPressed();

      (["p1", "p2"] as PlayerSlot[]).forEach((slot) => {
        const player = currentState.players[slot];
        const opponent = currentState.players[slot === "p1" ? "p2" : "p1"];
        const input = inputsRef.current[slot];
        input.justPressed = snapshots[slot] ?? new Set<InstantAction>();

        updatePlayerMovement(player, opponent, input, dt);

        if (input.justPressed.has("attack") && player.cooldowns.attack <= 0) {
          spawnBasicAttack(player, currentState);
        }
        if (input.justPressed.has("special")) {
          tryTriggerSpecial(player, opponent, currentState);
        }
      });

      updateHitboxes(currentState, dt);
      handleHitCollisions(currentState);
      applyRoundTimer(currentState, dt);
      checkVictory(currentState);

      drawStage(ctx);
      drawPlayer(ctx, currentState.players.p1);
      drawPlayer(ctx, currentState.players.p2);
      drawHitboxes(ctx, currentState.hitboxes);
      drawHud(ctx, currentState);

      if (currentState.winner) {
        active = false;
        onFinish(currentState.winner);
        return;
      }

      frameId = requestAnimationFrame(loop);
    };

    frameId = requestAnimationFrame(loop);

    return () => {
      active = false;
      cancelAnimationFrame(frameId);
    };
  }, [phase, selection.p1, selection.p2, onFinish, stateRef]);

  return (
    <div className="game-canvas-wrapper">
      <canvas ref={canvasRef} className="game-canvas" />
      <div className="controls-overlay">
        <div>
          <h3>Игрок 1</h3>
          <p>A / D — движение</p>
          <p>W — прыжок</p>
          <p>F — атака</p>
          <p>G — техника</p>
        </div>
        <div>
          <h3>Игрок 2</h3>
          <p>← / → — движение</p>
          <p>↑ — прыжок</p>
          <p>L — атака</p>
          <p>K — техника</p>
        </div>
      </div>
    </div>
  );
}

function FighterCard({
  fighter,
  selectedBy,
  onSelect,
}: {
  fighter: FighterDefinition;
  selectedBy: PlayerSlot[] | null;
  onSelect: (slot: PlayerSlot, fighter: FighterId) => void;
}) {
  return (
    <div className="fighter-card" style={{ borderColor: fighter.colors.primary }}>
      <div className="fighter-header" style={{ background: fighter.colors.primary }}>
        <span className="fighter-name">{fighter.name}</span>
        <span className="fighter-title">{fighter.title}</span>
      </div>
      <p className="fighter-description">{fighter.description}</p>
      <div className="fighter-technique">
        <h4>{fighter.stats.special.name}</h4>
        <p>{fighter.stats.special.description}</p>
        <ul>
          <li>Урон: {fighter.stats.special.damage}</li>
          <li>Чакра: {fighter.stats.special.energyCost}</li>
          <li>Перезарядка: {fighter.stats.special.cooldown.toFixed(1)} c</li>
        </ul>
      </div>
      <div className="fighter-actions">
        <button
          type="button"
          className={`select-button ${selectedBy?.includes("p1") ? "selected" : ""}`}
          onClick={() => onSelect("p1", fighter.id)}
        >
          Игрок 1
        </button>
        <button
          type="button"
          className={`select-button ${selectedBy?.includes("p2") ? "selected" : ""}`}
          onClick={() => onSelect("p2", fighter.id)}
        >
          Игрок 2
        </button>
      </div>
    </div>
  );
}

function SelectionScreen({
  selection,
  onSelect,
  onStart,
}: {
  selection: { p1: FighterId | null; p2: FighterId | null };
  onSelect: (slot: PlayerSlot, fighter: FighterId) => void;
  onStart: () => void;
}) {
  const assignedByFighter = useMemo(() => {
    const map = new Map<FighterId, PlayerSlot[]>();
    (Object.keys(FIGHTERS) as FighterId[]).forEach((id) => {
      map.set(id, []);
    });
    if (selection.p1) {
      map.get(selection.p1)?.push("p1");
    }
    if (selection.p2) {
      map.get(selection.p2)?.push("p2");
    }
    return map;
  }, [selection.p1, selection.p2]);

  return (
    <section className="selection-screen">
      <header>
        <h1>Naruto Sprite Clash</h1>
        <p>
          Выберите ниндзя и бросьте вызов другу. Используйте уникальные техники, чтобы одолеть соперника.
        </p>
      </header>
      <div className="selection-status">
        <div className="selection-slot">
          <span className="slot-label">Игрок 1</span>
          <span className="slot-value">
            {selection.p1 ? FIGHTERS[selection.p1].name : "Не выбран"}
          </span>
        </div>
        <div className="selection-slot">
          <span className="slot-label">Игрок 2</span>
          <span className="slot-value">
            {selection.p2 ? FIGHTERS[selection.p2].name : "Не выбран"}
          </span>
        </div>
      </div>
      <div className="fighters-grid">
        {(Object.values(FIGHTERS) as FighterDefinition[]).map((fighter) => (
          <FighterCard
            key={fighter.id}
            fighter={fighter}
            selectedBy={assignedByFighter.get(fighter.id) ?? null}
            onSelect={onSelect}
          />
        ))}
      </div>
      <footer>
        <button
          type="button"
          className="start-button"
          disabled={!selection.p1 || !selection.p2}
          onClick={onStart}
        >
          Начать бой
        </button>
      </footer>
    </section>
  );
}

function VictoryPanel({
  winner,
  selection,
  onRematch,
  onReset,
}: {
  winner: PlayerSlot;
  selection: { p1: FighterId | null; p2: FighterId | null };
  onRematch: () => void;
  onReset: () => void;
}) {
  const fighter = selection[winner];
  const winnerName = fighter ? FIGHTERS[fighter].name : "Игрок";
  return (
    <div className="victory-panel">
      <div className="victory-card">
        <h2>Победил {winner === "p1" ? "Игрок 1" : "Игрок 2"}</h2>
        <p>{winnerName} одержал верх!</p>
        <div className="victory-actions">
          <button type="button" onClick={onRematch}>
            Реванш
          </button>
          <button type="button" onClick={onReset}>
            Выбор персонажей
          </button>
        </div>
      </div>
    </div>
  );
}

export default function Home() {
  const [phase, setPhase] = useState<"select" | "fight" | "gameover">("select");
  const [selection, setSelection] = useState<{ p1: FighterId | null; p2: FighterId | null }>({
    p1: null,
    p2: null,
  });
  const [winner, setWinner] = useState<PlayerSlot | null>(null);
  const stateRef = useRef<GameState | null>(null);

  const handleSelect = (slot: PlayerSlot, fighter: FighterId) => {
    setSelection((prev) => ({
      ...prev,
      [slot]: fighter,
    }));
  };

  const handleStart = () => {
    setWinner(null);
    setPhase("fight");
  };

  const handleFinish = (slot: PlayerSlot) => {
    setWinner(slot);
    setPhase("gameover");
  };

  const handleRematch = () => {
    if (!selection.p1 || !selection.p2) {
      setPhase("select");
      return;
    }
    setWinner(null);
    setPhase("fight");
  };

  const handleReset = () => {
    setWinner(null);
    setSelection({ p1: null, p2: null });
    setPhase("select");
  };

  return (
    <main className="main-layout">
      {phase === "select" && (
        <SelectionScreen selection={selection} onSelect={handleSelect} onStart={handleStart} />
      )}

      {(phase === "fight" || phase === "gameover") && (
        <div className="arena">
          <GameCanvas
            stateRef={stateRef}
            phase={phase}
            selection={selection}
            onFinish={handleFinish}
          />
          {phase === "gameover" && winner && (
            <VictoryPanel
              winner={winner}
              selection={selection}
              onRematch={handleRematch}
              onReset={handleReset}
            />
          )}
          {phase === "fight" && (
            <button type="button" className="back-button" onClick={handleReset}>
              ← Сменить бойцов
            </button>
          )}
        </div>
      )}
    </main>
  );
}
