import { FORMATIONS, DIFFICULTIES } from './teams.js';

// Unified Three.js right-handed world space (meters):
//   x: -52.5 (left goal)  .. +52.5 (right goal)
//   y:  0 (turf surface)  .. +∞ (altitude)
//   z: -34 (far touchline) .. +34 (near touchline / camera side)
export const PITCH = {
  LENGTH: 105,
  WIDTH: 68,
  HALF_L: 52.5,
  HALF_W: 34,
  GOAL_WIDTH: 8.4,
  GOAL_HEIGHT: 2.65,
  GOAL_DEPTH: 2.5,
  PENALTY_LENGTH: 16.5,
  PENALTY_WIDTH: 40.3,
  SIX_YARD_LENGTH: 5.5,
  SIX_YARD_WIDTH: 18.3,
  CENTER_CIRCLE_R: 9.15,
  PENALTY_SPOT_DIST: 11,
};

const GRAVITY = 21.5;
const BALL_RADIUS = 0.24;
const PLAYER_RADIUS = 0.56;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function distXZ(ax, az, bx, bz) {
  return Math.hypot(bx - ax, bz - az);
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a, b, t) {
  const diff = normalizeAngle(b - a);
  return a + diff * clamp(t, 0, 1);
}

export class MatchEngine {
  constructor(sound, onEvent) {
    this.sound = sound;
    this.onEvent = onEvent || (() => {});

    this.config = {
      homeTeam: null,
      awayTeam: null,
      homeFormation: '4-4-2',
      awayFormation: '4-3-3',
      durationMinutes: 3,
      difficulty: 'pro',
      lighting: 'night',
      mode: 'pvc', // 'pvc' | 'spectate'
    };

    this.state = 'KICKOFF';
    this.stateTimer = 0;
    this.half = 1;
    this.matchSeconds = 0;
    this.realElapsed = 0;
    this.stoppageAdded = 0;
    this.homeAttackDir = 1; // +1 attacks +X (right goal), -1 attacks -X (left goal)
    this.mentality = 0; // -1 defensive, 0 balanced, +1 attacking

    this.score = { home: 0, away: 0 };
    this.goals = [];
    this.stats = this._emptyStats();

    this.players = [];
    this.ball = this._newBall();
    this.ballOwner = null;
    this.lastTouchPlayer = null;
    this.lastTouchTeam = null;
    this.lastShotPlayer = null;
    this.lastScoringTeam = null;
    this.activeHomePlayer = null;
    this.activeAwayPlayer = null;
    this.intendedPassTarget = null;
    this.kickoffTeam = 'home';
    this.setPiece = null;
    this.netRipple = { side: null, strength: 0, z: 0, y: 1.2 };
    this.ballTrail = [];
    this.telemetry = null;
    this.banner = { text: '', sub: '', timer: 0, kind: 'info' };

    this.aiDecisionTimer = 0;
    this.gkHoldTimer = 0;
    this.passReceiveTarget = null;
    this.passReceiveTimer = 0;
    this.eventsQueue = [];
    this.referee = { x: 0, z: -10, vx: 0, vz: 0, angle: Math.PI / 2, animPhase: 0 };
  }

  _emptyStats() {
    return {
      homePossFrames: 1,
      awayPossFrames: 1,
      shots: { home: 0, away: 0 },
      onTarget: { home: 0, away: 0 },
      passes: { home: 0, away: 0 },
      tackles: { home: 0, away: 0 },
      corners: { home: 0, away: 0 },
    };
  }

  _newBall() {
    return {
      x: 0,
      y: BALL_RADIUS,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      spin: 0,
    };
  }

  setupMatch(cfg) {
    this.config = { ...this.config, ...cfg };
    this.half = 1;
    this.matchSeconds = 0;
    this.realElapsed = 0;
    this.stoppageAdded = 0;
    this.homeAttackDir = 1;
    this.mentality = 0;
    this.score = { home: 0, away: 0 };
    this.goals = [];
    this.stats = this._emptyStats();
    this.kickoffTeam = 'home';
    this.ballTrail = [];
    this.netRipple = { side: null, strength: 0, z: 0, y: 1.2 };
    this.telemetry = null;
    this.passReceiveTarget = null;
    this.passReceiveTimer = 0;
    this.intendedPassTarget = null;
    this.lastScoringTeam = null;
    this.eventsQueue = [];
    this.referee = { x: -4, z: -11, vx: 0, vz: 0, angle: 0.4, animPhase: 0 };

    this._createPlayers();
    this._resetForKickoff('home', true);
  }

  setFormation(team, formationKey) {
    if (!FORMATIONS[formationKey]) return;
    if (team === 'home') this.config.homeFormation = formationKey;
    else this.config.awayFormation = formationKey;
    const f = FORMATIONS[formationKey];
    const teamPlayers = this.players.filter((p) => p.team === team);
    teamPlayers.forEach((p, i) => {
      const slot = f.slots[i];
      if (slot) {
        p.anchorX = slot.x;
        p.anchorZ = slot.y;
      }
    });
  }

  cycleMentality() {
    if (this.mentality === 0) this.mentality = 1;
    else if (this.mentality === 1) this.mentality = -1;
    else this.mentality = 0;
    const labels = { '-1': '稳守反击', 0: '攻守平衡', 1: '全力进攻' };
    this._showTelemetry(`战术切换 · ${labels[this.mentality]}`);
    return this.mentality;
  }

  _createPlayers() {
    this.players = [];
    const buildTeam = (teamObj, side, formationKey) => {
      const formation = FORMATIONS[formationKey] || FORMATIONS['4-4-2'];
      teamObj.players.forEach((pData, idx) => {
        const slot = formation.slots[idx] || { pos: pData.pos, x: 0.5, y: 0.5 };
        this.players.push({
          id: `${side}-${idx}`,
          index: idx,
          team: side,
          teamData: teamObj,
          num: pData.num,
          pos: slot.pos,
          name: pData.name,
          spd: pData.spd,
          sho: pData.sho,
          pas: pData.pas,
          def: pData.def,
          gk: pData.gk,
          anchorX: slot.x, // normalized 0 (own goal) .. 1 (opp goal)
          anchorZ: slot.y, // normalized 0 (far) .. 1 (near)
          x: 0,
          z: 0,
          vx: 0,
          vz: 0,
          angle: side === 'home' ? 0 : Math.PI, // 0 = +X, PI/2 = +Z, -PI/2 = -Z
          stamina: 100,
          kickAnim: 0,
          kickFoot: 1,
          slideTimer: 0,
          slideDirX: 0,
          slideDirZ: 0,
          stealCooldown: 0,
          stunTimer: 0,
          animPhase: Math.random() * Math.PI * 2,
          isGK: slot.pos === 'GK',
          saveDiveTimer: 0,
          saveDiveDir: 0, // -1 far (-Z), +1 near (+Z)
          celebrateTimer: 0,
          sprinting: false,
        });
      });
    };

    buildTeam(this.config.homeTeam, 'home', this.config.homeFormation);
    buildTeam(this.config.awayTeam, 'away', this.config.awayFormation);
    this.activeHomePlayer = this.players.find((p) => p.team === 'home' && p.index === 9);
    this.activeAwayPlayer = this.players.find((p) => p.team === 'away' && p.index === 9);
  }

  getAttackDir(team) {
    return team === 'home' ? this.homeAttackDir : -this.homeAttackDir;
  }

  getFormationTarget(p, useBallShift = true) {
    const dir = this.getAttackDir(p.team);
    let nx = p.anchorX;
    let nz = p.anchorZ;

    if (p.isGK) {
      const ownGoalX = dir === 1 ? -PITCH.HALF_L : PITCH.HALF_L;
      const advance = Math.max(0, (this.ball.x - ownGoalX) * dir);
      const gx = ownGoalX + dir * clamp(1.9 + advance * 0.052, 1.8, 5.4);
      const gz = clamp(this.ball.z * 0.24, -4.1, 4.1);
      return { x: gx, z: gz };
    }

    if (useBallShift) {
      const hasBall = this.ballOwner && this.ballOwner.team === p.team;
      const ballNormX = dir === 1 ? (this.ball.x + PITCH.HALF_L) / PITCH.LENGTH : (PITCH.HALF_L - this.ball.x) / PITCH.LENGTH;
      const ballNormZ = (this.ball.z + PITCH.HALF_W) / PITCH.WIDTH;

      const shiftX = (ballNormX - 0.5) * 0.44;
      const possessBoost = hasBall ? 0.095 : -0.05;
      const mentBoost = p.team === 'home' ? this.mentality * 0.08 : 0;
      nx = clamp(nx + shiftX + possessBoost + mentBoost, 0.11, 0.89);

      const shiftZ = (ballNormZ - 0.5) * (hasBall ? 0.22 : 0.30);
      nz = clamp(nz + shiftZ, 0.06, 0.94);
    }

    const x = dir === 1
      ? -PITCH.HALF_L + nx * PITCH.LENGTH
      : PITCH.HALF_L - nx * PITCH.LENGTH;
    const z = -PITCH.HALF_W + nz * PITCH.WIDTH;
    return { x, z };
  }

  _resetForKickoff(kickTeam, isMatchStart = false) {
    this.kickoffTeam = kickTeam;
    this.ball = this._newBall();
    this.ballOwner = null;
    this.ballTrail = [];
    this.passReceiveTarget = null;
    this.intendedPassTarget = null;
    this.setPiece = null;
    this.gkHoldTimer = 0;

    for (const p of this.players) {
      const dir = this.getAttackDir(p.team);
      const t = this.getFormationTarget(p, false);
      p.x = dir === 1 ? Math.min(t.x, -4) : Math.max(t.x, 4);
      p.z = t.z;
      p.vx = 0;
      p.vz = 0;
      p.angle = dir === 1 ? 0 : Math.PI;
      p.kickAnim = 0;
      p.slideTimer = 0;
      p.stunTimer = 0;
      p.saveDiveTimer = 0;
      p.celebrateTimer = 0;
      p.stealCooldown = 0;
      p.sprinting = false;
    }

    // Two strikers at center spot
    const strikers = this.players.filter((p) => p.team === kickTeam && !p.isGK).slice(-2);
    const dir = this.getAttackDir(kickTeam);
    if (strikers[0]) {
      strikers[0].x = -dir * 1.1;
      strikers[0].z = 0;
      strikers[0].angle = dir === 1 ? 0 : Math.PI;
      if (kickTeam === 'home') this.activeHomePlayer = strikers[0];
      else this.activeAwayPlayer = strikers[0];
    }
    if (strikers[1]) {
      strikers[1].x = -dir * 4.2;
      strikers[1].z = 5.2;
    }

    // Push opponents outside center circle
    for (const p of this.players) {
      if (p.team !== kickTeam) {
        const d = distXZ(p.x, p.z, 0, 0);
        if (d < PITCH.CENTER_CIRCLE_R + 1.2) {
          const oppDir = this.getAttackDir(p.team);
          p.x = -oppDir * (PITCH.CENTER_CIRCLE_R + 2.6);
        }
      }
    }

    this.state = 'KICKOFF';
    this.stateTimer = isMatchStart ? 1.15 : 0.9;
    this._showBanner(isMatchStart ? 'KICK OFF' : '开球', `${this.config.homeTeam.name} vs ${this.config.awayTeam.name}`, 1.2, 'info');
  }

  startSecondHalf() {
    this.half = 2;
    this.matchSeconds = 45 * 60;
    this.stoppageAdded = 0;
    this.homeAttackDir = -1;
    for (const p of this.players) {
      p.stamina = Math.min(100, p.stamina + 30);
    }
    this._resetForKickoff('away', false);
    this._showBanner('下半场开始', '交换场地', 1.4, 'info');
    if (this.sound) this.sound.whistle('kickoff');
  }

  _showBanner(text, sub = '', duration = 1.6, kind = 'info') {
    this.banner = { text, sub, timer: duration, kind };
  }

  _showTelemetry(text, duration = 2.6) {
    this.telemetry = { text, timer: duration };
  }

  getClockDisplay() {
    const mins = Math.floor(this.matchSeconds / 60);
    const secs = Math.floor(this.matchSeconds % 60);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  getMinuteInt() {
    return Math.max(1, Math.min(95, Math.floor(this.matchSeconds / 60) + 1));
  }

  getPossessionPct() {
    const total = this.stats.homePossFrames + this.stats.awayPossFrames;
    const home = Math.round((this.stats.homePossFrames / total) * 100);
    return { home, away: 100 - home };
  }

  update(dt, input) {
    if (this.banner.timer > 0) this.banner.timer = Math.max(0, this.banner.timer - dt);
    if (this.telemetry && this.telemetry.timer > 0) {
      this.telemetry.timer -= dt;
      if (this.telemetry.timer <= 0) this.telemetry = null;
    }
    if (this.netRipple.strength > 0) {
      this.netRipple.strength = Math.max(0, this.netRipple.strength - dt * 1.15);
    }

    if (this.state === 'HALFTIME' || this.state === 'FULLTIME') return;

    if (this.config.mode === 'pvc' && input && input.consumePress('mentality')) {
      this.cycleMentality();
    }

    if (this.state === 'KICKOFF') {
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'PLAYING';
        if (this.sound && this.realElapsed < 0.2) this.sound.whistle('kickoff');
        const taker = this.players.find((p) => p.team === this.kickoffTeam && !p.isGK && distXZ(p.x, p.z, 0, 0) < 3.5);
        if (taker) {
          const mate = this._findBestPassTarget(taker, -this.getAttackDir(taker.team) * 0.35, 0.2, 20);
          if (mate) {
            this._kickBallPass(taker, mate.x, mate.z, 14.5, 0, '开球短传');
          } else {
            this.ballOwner = taker;
          }
        }
      }
      return;
    }

    if (this.state === 'GOAL_CELEBRATION') {
      this.stateTimer -= dt;
      this._updateBallPhysics(dt, true);
      for (const p of this.players) {
        p.vx *= 0.90;
        p.vz *= 0.90;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        if (p.team === this.lastScoringTeam) {
          p.celebrateTimer = Math.max(0, p.celebrateTimer - dt);
          p.animPhase += dt * 10;
        }
      }
      if (this.stateTimer <= 0) {
        const concede = this.lastScoringTeam === 'home' ? 'away' : 'home';
        this._resetForKickoff(concede, false);
        if (this.sound) this.sound.whistle('kickoff');
      }
      return;
    }

    if (this.state === 'THROW_IN' || this.state === 'CORNER' || this.state === 'GOAL_KICK') {
      this._updateSetPiece(dt, input);
      return;
    }

    // Active PLAYING state
    this.realElapsed += dt;
    const matchSpeedScale = (90 * 60) / (this.config.durationMinutes * 60);
    this.matchSeconds += dt * matchSpeedScale;

    if (this.ballOwner) {
      if (this.ballOwner.team === 'home') this.stats.homePossFrames++;
      else this.stats.awayPossFrames++;
    } else if (this.lastTouchTeam) {
      if (this.lastTouchTeam === 'home') this.stats.homePossFrames++;
      else this.stats.awayPossFrames++;
    }

    if (this.passReceiveTimer > 0) {
      this.passReceiveTimer -= dt;
      if (this.passReceiveTimer <= 0) this.passReceiveTarget = null;
    }

    this._updateActivePlayerSelection(input);

    // Live intended pass target indicator for 1P
    if (this.config.mode === 'pvc' && this.ballOwner === this.activeHomePlayer && input) {
      const mv = input.getMoveVector();
      const ax = mv.mag > 0.12 ? mv.x : Math.cos(this.activeHomePlayer.angle);
      const az = mv.mag > 0.12 ? mv.y : Math.sin(this.activeHomePlayer.angle);
      this.intendedPassTarget = this._findBestPassTarget(this.activeHomePlayer, ax, az, 40);
    } else {
      this.intendedPassTarget = null;
    }

    this.aiDecisionTimer -= dt;
    const runAI = this.aiDecisionTimer <= 0;
    if (runAI) this.aiDecisionTimer = 0.14;

    const homePresser = this._findBestPresser('home');
    const awayPresser = this._findBestPresser('away');

    for (const p of this.players) {
      if (p.kickAnim > 0) p.kickAnim = Math.max(0, p.kickAnim - dt * 3.6);
      if (p.stealCooldown > 0) p.stealCooldown = Math.max(0, p.stealCooldown - dt);
      if (p.stunTimer > 0) p.stunTimer = Math.max(0, p.stunTimer - dt);
      if (p.saveDiveTimer > 0) p.saveDiveTimer = Math.max(0, p.saveDiveTimer - dt);
      if (p.celebrateTimer > 0) p.celebrateTimer = Math.max(0, p.celebrateTimer - dt);

      const isUserControlled = this.config.mode === 'pvc' && p === this.activeHomePlayer && !p.isGK;

      if (p.slideTimer > 0) {
        this._updateSlideTackle(p, dt);
        continue;
      }

      if (p.stunTimer > 0) {
        p.vx *= 0.85;
        p.vz *= 0.85;
        p.x += p.vx * dt;
        p.z += p.vz * dt;
        p.sprinting = false;
        continue;
      }

      if (isUserControlled && input) {
        this._updateHumanPlayer(p, dt, input);
      } else {
        const isPresser = (p === homePresser && p.team === 'home') || (p === awayPresser && p.team === 'away');
        this._updateAIPlayer(p, dt, isPresser, runAI);
      }
    }

    this._resolvePlayerSeparation();
    this._updateReferee(dt);
    this._updateBallControl(dt);
    this._updateBallPhysics(dt, false);

    // GK quick distribution
    if (this.ballOwner && this.ballOwner.isGK) {
      this.gkHoldTimer += dt;
      if (this.gkHoldTimer > 1.15) {
        this.gkHoldTimer = 0;
        const gk = this.ballOwner;
        const mate = this._findBestPassTarget(gk, this.getAttackDir(gk.team) * 0.8, 0, 44);
        if (mate) {
          this._kickBallPass(gk, mate.x, mate.z, 20.5, 7.6, '门将手抛/大脚');
        } else {
          this._kickBallRaw(gk, this.getAttackDir(gk.team) * 25, 9.6, (Math.random() - 0.5) * 10, 0);
        }
      }
    } else {
      this.gkHoldTimer = 0;
    }

    // Half-time & full-time checks
    if (this.half === 1 && this.matchSeconds >= 45 * 60 + this.stoppageAdded * 60) {
      if (this._ballNearGoal()) {
        this.stoppageAdded = Math.min(2, this.stoppageAdded + 0.5);
      } else {
        this.state = 'HALFTIME';
        this._showBanner('HALF TIME', `${this.score.home} - ${this.score.away}`, 3, 'halftime');
        if (this.sound) this.sound.whistle('halftime');
        this.onEvent('halftime');
      }
    } else if (this.half === 2 && this.matchSeconds >= 90 * 60 + this.stoppageAdded * 60) {
      if (this._ballNearGoal() && this.stoppageAdded < 3) {
        this.stoppageAdded += 0.5;
      } else {
        this.state = 'FULLTIME';
        this._showBanner('FULL TIME', `${this.score.home} - ${this.score.away}`, 5, 'fulltime');
        if (this.sound) this.sound.whistle('fulltime');
        this.onEvent('fulltime');
      }
    }
  }

  _ballNearGoal() {
    return Math.abs(this.ball.x) > PITCH.HALF_L - 22 && Math.abs(this.ball.z) < 22;
  }

  _updateSetPiece(dt, input) {
    const sp = this.setPiece;
    if (!sp) {
      this.state = 'PLAYING';
      return;
    }
    sp.timer += dt;

    for (const p of this.players) {
      let tx, tz;
      if (p === sp.taker) {
        tx = sp.x;
        tz = sp.z;
      } else if (sp.type === 'CORNER') {
        const goalX = this.getAttackDir(sp.team) * PITCH.HALF_L;
        if (p.isGK) {
          const t = this.getFormationTarget(p, true);
          tx = t.x;
          tz = t.z;
        } else if (p.pos === 'FW' || (p.pos === 'DF' && p.index % 2 === 0)) {
          const offsetX = -this.getAttackDir(sp.team) * (7 + (p.index % 4) * 2.5);
          tx = clamp(goalX + offsetX, -PITCH.HALF_L + 3, PITCH.HALF_L - 3);
          tz = clamp(((p.index % 5) - 2) * 3.6 + (p.team === sp.team ? 0.6 : -0.6), -18, 18);
        } else {
          const t = this.getFormationTarget(p, true);
          tx = t.x;
          tz = t.z;
        }
      } else {
        const t = this.getFormationTarget(p, true);
        tx = t.x;
        tz = t.z;
      }
      const d = distXZ(p.x, p.z, tx, tz);
      if (d > 0.3) {
        const move = Math.min(d, 10 * dt);
        p.x += ((tx - p.x) / d) * move;
        p.z += ((tz - p.z) / d) * move;
        p.animPhase += dt * 7;
      }
      p.angle = Math.atan2(this.ball.z - p.z, this.ball.x - p.x);
    }

    this.ball.x = sp.x;
    this.ball.y = BALL_RADIUS;
    this.ball.z = sp.z;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.vz = 0;
    this.ballOwner = null;

    const isHumanTurn = this.config.mode === 'pvc' && sp.team === 'home';
    const userPressed = isHumanTurn && input && (
      input.consumePress('pass') || input.consumePress('long') || input.consumePress('shoot') || input.consumePress('through')
    );

    if (userPressed || sp.timer > (isHumanTurn ? 2.4 : 1.0)) {
      const taker = sp.taker;
      if (sp.type === 'CORNER') {
        const goalX = this.getAttackDir(sp.team) * (PITCH.HALF_L - 10);
        const targetZ = (Math.random() - 0.5) * 9;
        const spin = sp.z < 0 ? 0.35 : -0.35;
        this._kickBallPass(taker, goalX, targetZ, 21.5, 9.6, '角球传中', spin);
      } else if (sp.type === 'GOAL_KICK') {
        const mate = this._findBestPassTarget(taker, this.getAttackDir(sp.team) * 0.7, 0, 38);
        if (mate) {
          this._kickBallPass(taker, mate.x, mate.z, 19.5, 6.2, '门球开出');
        } else {
          this._kickBallRaw(taker, this.getAttackDir(sp.team) * 24, 9.2, (Math.random() - 0.5) * 8, 0);
        }
      } else {
        const mate = this._findBestPassTarget(taker, this.getAttackDir(sp.team) * 0.3, sp.z < 0 ? 0.6 : -0.6, 26);
        if (mate) {
          this._kickBallPass(taker, mate.x, mate.z, 14.5, 3.2, '界外球');
        } else {
          this._kickBallRaw(taker, this.getAttackDir(sp.team) * 10, 3.2, sp.z < 0 ? 10 : -10, 0);
        }
      }
      this.setPiece = null;
      this.state = 'PLAYING';
    }
  }

  _updateActivePlayerSelection(input) {
    if (this.ballOwner && this.ballOwner.team === 'home' && !this.ballOwner.isGK) {
      this.activeHomePlayer = this.ballOwner;
    } else if (this.passReceiveTarget && this.passReceiveTarget.team === 'home' && !this.passReceiveTarget.isGK) {
      this.activeHomePlayer = this.passReceiveTarget;
    } else if (this.config.mode === 'pvc' && input && input.consumePress('switch')) {
      this.activeHomePlayer = this._findNextClosestPlayer('home', this.activeHomePlayer);
    } else if (!this.activeHomePlayer || this.activeHomePlayer.isGK) {
      this.activeHomePlayer = this._findNextClosestPlayer('home', null);
    } else if (this.ballOwner && this.ballOwner.team === 'away') {
      const curD = distXZ(this.activeHomePlayer.x, this.activeHomePlayer.z, this.ball.x, this.ball.z);
      const best = this._findNextClosestPlayer('home', null);
      const bestD = distXZ(best.x, best.z, this.ball.x, this.ball.z);
      if (bestD < curD - 9.5) {
        this.activeHomePlayer = best;
      }
    }

    if (this.ballOwner && this.ballOwner.team === 'away' && !this.ballOwner.isGK) {
      this.activeAwayPlayer = this.ballOwner;
    } else {
      this.activeAwayPlayer = this._findNextClosestPlayer('away', null);
    }
  }

  _findNextClosestPlayer(team, exclude) {
    let best = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== team || p.isGK || p === exclude) continue;
      const d = distXZ(p.x, p.z, this.ball.x, this.ball.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best || this.players.find((p) => p.team === team && !p.isGK);
  }

  _findBestPresser(team) {
    if (this.ballOwner && this.ballOwner.team === team) return this.ballOwner;
    let best = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== team || p.isGK) continue;
      if (this.config.mode === 'pvc' && team === 'home' && p === this.activeHomePlayer) continue;
      const d = distXZ(p.x, p.z, this.ball.x, this.ball.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  _updateHumanPlayer(p, dt, input) {
    const mv = input.getMoveVector(); // x = left/right (-1..1), y = up/down (-1..1 -> world z)
    const sprinting = input.isDown('sprint') && p.stamina > 8;
    const finesseHeld = input.isDown('finesse');
    const chipHeld = input.isDown('switch');
    const hasBall = this.ballOwner === p;

    const baseSpeed = 5.5 + (p.spd / 100) * 2.6;
    let maxSpeed = baseSpeed;
    if (sprinting) maxSpeed *= 1.25;
    if (hasBall) maxSpeed *= finesseHeld ? 0.78 : 0.90;

    p.sprinting = sprinting && mv.mag > 0.1;

    if (!hasBall && input.isDown('pass')) {
      // Press / Jockey toward ball
      const dx = this.ball.x - p.x;
      const dz = this.ball.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.2) {
        p.vx += ((dx / d) * maxSpeed * 1.05 - p.vx) * Math.min(1, dt * 11);
        p.vz += ((dz / d) * maxSpeed * 1.05 - p.vz) * Math.min(1, dt * 11);
        p.angle = lerpAngle(p.angle, Math.atan2(dz, dx), dt * 14);
      }
      p.sprinting = true;
    } else if (mv.mag > 0.08) {
      const tx = mv.x * maxSpeed * mv.mag;
      const tz = mv.y * maxSpeed * mv.mag;
      p.vx += (tx - p.vx) * Math.min(1, dt * 12);
      p.vz += (tz - p.vz) * Math.min(1, dt * 12);
      p.angle = lerpAngle(p.angle, Math.atan2(mv.y, mv.x), dt * 15);
    } else {
      p.vx *= Math.pow(0.05, dt);
      p.vz *= Math.pow(0.05, dt);
    }

    const speed = Math.hypot(p.vx, p.vz);
    if (p.sprinting && speed > 3) {
      p.stamina = Math.max(0, p.stamina - dt * 11);
    } else {
      p.stamina = Math.min(100, p.stamina + dt * (speed < 1.5 ? 10 : 4.8));
    }

    p.x = clamp(p.x + p.vx * dt, -PITCH.HALF_L + 0.8, PITCH.HALF_L - 0.8);
    p.z = clamp(p.z + p.vz * dt, -PITCH.HALF_W + 0.8, PITCH.HALF_W - 0.8);
    if (speed > 0.5) p.animPhase += dt * (4 + speed * 1.85);

    if (mv.mag > 0.08) {
      p.aimAngle = Math.atan2(mv.y, mv.x);
    } else {
      p.aimAngle = p.angle;
    }

    if (hasBall) {
      const dirX = mv.mag > 0.12 ? mv.x : Math.cos(p.angle);
      const dirZ = mv.mag > 0.12 ? mv.y : Math.sin(p.angle);

      const shootRel = input.consumeRelease('shoot');
      if (shootRel !== null) {
        this._executeHumanShot(p, shootRel, finesseHeld, chipHeld, dirX, dirZ);
        return;
      }

      const longRel = input.consumeRelease('long');
      if (longRel !== null) {
        this._executeHumanLongPass(p, longRel, dirX, dirZ);
        return;
      }

      const passRel = input.consumeRelease('pass');
      if (passRel !== null) {
        this._executeHumanPass(p, passRel, dirX, dirZ);
        return;
      }

      if (input.consumePress('through')) {
        this._executeHumanThroughBall(p, dirX, dirZ);
        return;
      }
    } else {
      if (input.consumePress('long')) {
        this._startSlideTackle(p);
      } else if (input.consumePress('shoot')) {
        this._attemptTackle(p, 2.35);
      }
    }

    // GK Rush
    if (!hasBall && input.isDown('through')) {
      const gk = this.players.find((pl) => pl.team === 'home' && pl.isGK);
      if (gk && distXZ(gk.x, gk.z, this.ball.x, this.ball.z) < 28) {
        const dx = this.ball.x - gk.x;
        const dz = this.ball.z - gk.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.3) {
          gk.x += (dx / d) * 6.8 * dt;
          gk.z += (dz / d) * 6.8 * dt;
          gk.angle = Math.atan2(dz, dx);
          gk.animPhase += dt * 11;
        }
      }
    }
  }

  _executeHumanShot(p, power, finesse, chip, aimX, aimZ) {
    const dir = this.getAttackDir(p.team);
    const goalX = dir * PITCH.HALF_L;
    const sweetSpot = power >= 0.50 && power <= 0.84;

    let targetZ = aimZ * 3.85;
    if (dir * aimX < -0.3) targetZ = 0;
    targetZ = clamp(targetZ, -PITCH.GOAL_WIDTH / 2 + 0.38, PITCH.GOAL_WIDTH / 2 - 0.38);

    const accFactor = (sweetSpot ? 1.0 : power > 0.88 ? 0.62 : 0.85) * (0.72 + (p.sho / 100) * 0.28);
    targetZ += (Math.random() - 0.5) * (1 - accFactor) * 4.0;

    const dx = goalX - p.x;
    const dz = targetZ - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;

    let speed, vy, spin, kind;
    if (chip) {
      speed = 16.5 + power * 7.5;
      vy = 9.2 + power * 3.2;
      spin = 0;
      kind = '轻巧挑射';
    } else if (finesse) {
      speed = 22.5 + power * 12;
      vy = clamp(2.0 + power * 4.6, 1.8, 7.6);
      spin = (targetZ < 0 ? -0.46 : 0.46) * dir;
      kind = '弧线搓射';
    } else {
      speed = 25.5 + power * 16 + (sweetSpot ? 3.5 : 0);
      vy = clamp(2.0 + power * 5.4 + (power > 0.88 ? 3.3 : 0), 1.6, 10.2);
      spin = 0;
      kind = sweetSpot ? '黄金重炮' : power > 0.88 ? '大力爆射' : '射门';
    }

    this._kickBallRaw(p, nx * speed, vy, nz * speed, spin);
    this.lastShotPlayer = p;
    this.stats.shots[p.team]++;
    if (Math.abs(targetZ) <= PITCH.GOAL_WIDTH / 2 + 0.4) {
      this.stats.onTarget[p.team]++;
    }

    const kmh = Math.round(Math.hypot(nx * speed, vy, nz * speed) * 3.15);
    this._showTelemetry(`${p.name} · ${kind} ${kmh} km/h (${Math.round(power * 100)}%)`);
  }

  _executeHumanPass(p, power, aimX, aimZ) {
    const mate = this._findBestPassTarget(p, aimX, aimZ, 40);
    if (mate) {
      const d = distXZ(p.x, p.z, mate.x, mate.z);
      const speed = clamp(12.8 + d * 0.38 + power * 8.5, 13, 27);
      this._kickBallPass(p, mate.x + mate.vx * 0.16, mate.z + mate.vz * 0.16, speed, 0, '短传');
      this.passReceiveTarget = mate;
      this.passReceiveTimer = 0.8;
    } else {
      const speed = 15 + power * 10;
      this._kickBallRaw(p, aimX * speed, 0, aimZ * speed, 0);
      this.stats.passes[p.team]++;
    }
  }

  _executeHumanThroughBall(p, aimX, aimZ) {
    const dir = this.getAttackDir(p.team);
    const mate = this._findBestPassTarget(p, aimX, aimZ, 44, true);
    if (mate) {
      const tx = clamp(mate.x + dir * 9.5, -PITCH.HALF_L + 2, PITCH.HALF_L - 2);
      const tz = clamp(mate.z + aimZ * 3.0, -PITCH.HALF_W + 3, PITCH.HALF_W - 3);
      this._kickBallPass(p, tx, tz, 20.5, 1.4, '直塞身后');
      this.passReceiveTarget = mate;
      this.passReceiveTimer = 1.1;
    } else {
      this._kickBallRaw(p, (aimX + dir * 0.4) * 18, 1.4, aimZ * 18, 0);
      this.stats.passes[p.team]++;
    }
  }

  _executeHumanLongPass(p, power, aimX, aimZ) {
    const dir = this.getAttackDir(p.team);
    const nearWide = Math.abs(p.z) > 19;
    const inOppHalf = p.x * dir > 10;
    if (nearWide && inOppHalf) {
      const goalX = dir * (PITCH.HALF_L - 10);
      const targetZ = (Math.random() - 0.5) * 8;
      const spin = p.z < 0 ? 0.32 : -0.32;
      this._kickBallPass(p, goalX, targetZ, 21 + power * 7, 8.6 + power * 2.5, '边路传中', spin);
      return;
    }

    const mate = this._findBestPassTarget(p, aimX, aimZ, 58);
    if (mate) {
      const d = distXZ(p.x, p.z, mate.x, mate.z);
      const speed = clamp(16 + d * 0.34 + power * 7, 17, 29);
      this._kickBallPass(p, mate.x, mate.z, speed, 6.8 + power * 3.2, '长传转移');
      this.passReceiveTarget = mate;
      this.passReceiveTimer = 1.15;
    } else {
      this._kickBallRaw(p, aimX * (22 + power * 10), 7.8 + power * 3.5, aimZ * (22 + power * 10), 0);
      this.stats.passes[p.team]++;
    }
  }

  _findBestPassTarget(p, aimX, aimZ, maxRange = 36, forwardOnly = false) {
    const aimLen = Math.hypot(aimX, aimZ);
    const ax = aimLen > 0.1 ? aimX / aimLen : Math.cos(p.angle);
    const az = aimLen > 0.1 ? aimZ / aimLen : Math.sin(p.angle);
    const dir = this.getAttackDir(p.team);

    let best = null;
    let bestScore = -Infinity;

    for (const m of this.players) {
      if (m.team !== p.team || m === p) continue;
      const dx = m.x - p.x;
      const dz = m.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d < 3.5 || d > maxRange) continue;
      if (forwardOnly && dx * dir < 2) continue;

      const dot = (dx * ax + dz * az) / d;
      if (dot < (forwardOnly ? 0.08 : -0.15)) continue;

      const score = dot * 2.4 - (d / maxRange) * 0.9 + (m.pos === 'FW' ? 0.25 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    return best;
  }

  _updateAIPlayer(p, dt, isPresser, runAI) {
    const diff = DIFFICULTIES[this.config.difficulty] || DIFFICULTIES.pro;
    const speedMult = p.team === 'home' ? 1.0 : diff.speedMult;
    const baseSpeed = (5.0 + (p.spd / 100) * 2.4) * speedMult;
    const hasBall = this.ballOwner === p;

    if (p.isGK) {
      this._updateGoalkeeper(p, dt, diff);
      return;
    }

    if (hasBall) {
      this._updateAIBallCarrier(p, dt, baseSpeed, diff, runAI);
      return;
    }

    let target;
    let sprint = false;
    if (isPresser && this.ballOwner?.team !== p.team) {
      target = { x: this.ball.x, z: this.ball.z };
      const dBall = distXZ(p.x, p.z, this.ball.x, this.ball.z);
      sprint = dBall < diff.pressDist + 4;
      if (dBall < 1.9 && this.ballOwner && this.ballOwner.team !== p.team) {
        if (Math.random() < diff.reaction * dt * 4.2) {
          this._attemptTackle(p, 2.0);
        }
      }
    } else if (this.passReceiveTarget === p) {
      target = { x: this.ball.x + this.ball.vx * 0.16, z: this.ball.z + this.ball.vz * 0.16 };
      sprint = true;
    } else {
      target = this.getFormationTarget(p, true);
      if (this.ballOwner && this.ballOwner.team === p.team && p.pos === 'FW') {
        target.x = clamp(target.x + this.getAttackDir(p.team) * 7.5, -PITCH.HALF_L + 8, PITCH.HALF_L - 8);
      }
    }

    const dx = target.x - p.x;
    const dz = target.z - p.z;
    const d = Math.hypot(dx, dz);
    const maxS = baseSpeed * (sprint && p.stamina > 12 ? 1.15 : 0.94);
    p.sprinting = sprint && d > 2.5;

    if (d > 0.5) {
      const factor = Math.min(1, d / 3.5);
      p.vx += ((dx / d) * maxS * factor - p.vx) * Math.min(1, dt * 8.5);
      p.vz += ((dz / d) * maxS * factor - p.vz) * Math.min(1, dt * 8.5);
      p.angle = lerpAngle(p.angle, Math.atan2(dz, dx), dt * 10);
    } else {
      p.vx *= Math.pow(0.08, dt);
      p.vz *= Math.pow(0.08, dt);
      p.angle = lerpAngle(p.angle, Math.atan2(this.ball.z - p.z, this.ball.x - p.x), dt * 6);
    }

    const spd = Math.hypot(p.vx, p.vz);
    p.stamina = clamp(p.stamina + (p.sprinting && spd > 4 ? -dt * 6 : dt * 4.5), 10, 100);
    p.x = clamp(p.x + p.vx * dt, -PITCH.HALF_L + 0.8, PITCH.HALF_L - 0.8);
    p.z = clamp(p.z + p.vz * dt, -PITCH.HALF_W + 0.8, PITCH.HALF_W - 0.8);
    if (spd > 0.5) p.animPhase += dt * (4 + spd * 1.8);
  }

  _updateAIBallCarrier(p, dt, baseSpeed, diff, runAI) {
    const dir = this.getAttackDir(p.team);
    const goalX = dir * PITCH.HALF_L;
    const distToGoal = Math.hypot(goalX - p.x, -p.z);

    let tx = goalX;
    let tz = 0;
    let nearestDef = null;
    let nearestDefD = Infinity;
    for (const opp of this.players) {
      if (opp.team === p.team) continue;
      const d = distXZ(p.x, p.z, opp.x, opp.z);
      if (d < nearestDefD) {
        nearestDefD = d;
        nearestDef = opp;
      }
    }

    if (nearestDef && nearestDefD < 7) {
      tz += p.z < nearestDef.z ? -13 : 13;
    }

    const dx = tx - p.x;
    const dz = tz - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const spd = baseSpeed * 0.86;
    p.vx += ((dx / d) * spd - p.vx) * Math.min(1, dt * 8);
    p.vz += ((dz / d) * spd - p.vz) * Math.min(1, dt * 8);
    p.angle = lerpAngle(p.angle, Math.atan2(p.vz, p.vx), dt * 10);
    p.x = clamp(p.x + p.vx * dt, -PITCH.HALF_L + 0.8, PITCH.HALF_L - 0.8);
    p.z = clamp(p.z + p.vz * dt, -PITCH.HALF_W + 0.8, PITCH.HALF_W - 0.8);
    p.sprinting = false;
    p.animPhase += dt * (4 + Math.hypot(p.vx, p.vz) * 1.8);

    if (!runAI) return;

    if (distToGoal < 24 && (distToGoal < 14 || Math.random() < 0.36 * diff.reaction)) {
      const targetZ = (Math.random() - 0.5) * (PITCH.GOAL_WIDTH - 1.2) + (1 - diff.shotAcc) * (Math.random() - 0.5) * 3.5;
      const sdx = goalX - p.x;
      const sdz = targetZ - p.z;
      const sd = Math.hypot(sdx, sdz) || 1;
      const power = clamp(0.48 + (distToGoal / 30) * 0.4, 0.45, 0.88);
      const speed = 25 + power * 13;
      this._kickBallRaw(p, (sdx / sd) * speed, 2.2 + power * 3.4, (sdz / sd) * speed, 0);
      this.lastShotPlayer = p;
      this.stats.shots[p.team]++;
      if (Math.abs(targetZ) <= PITCH.GOAL_WIDTH / 2) {
        this.stats.onTarget[p.team]++;
      }
      this._showTelemetry(`${p.name} · 射门 ${Math.round(speed * 3.15)} km/h`);
      return;
    }

    const inCornerZone = p.x * dir > PITCH.HALF_L - 22 && Math.abs(p.z) > 19;
    if (inCornerZone && Math.random() < 0.55) {
      const cx = dir * (PITCH.HALF_L - 11);
      const cz = (Math.random() - 0.5) * 7;
      this._kickBallPass(p, cx, cz, 22, 8.2, '边路传中');
      return;
    }

    const pressured = nearestDefD < 6.5;
    if ((pressured && Math.random() < 0.65 * diff.reaction) || Math.random() < 0.16) {
      const mate = this._findBestPassTarget(p, dir * 0.85, (Math.random() - 0.5) * 0.6, 36);
      if (mate) {
        const md = distXZ(p.x, p.z, mate.x, mate.z);
        const err = (1 - diff.passAcc) * 4.5;
        this._kickBallPass(
          p,
          mate.x + (Math.random() - 0.5) * err,
          mate.z + (Math.random() - 0.5) * err,
          clamp(13 + md * 0.36, 13.5, 25),
          md > 26 ? 4.5 : 0,
          '短传'
        );
        this.passReceiveTarget = mate;
        this.passReceiveTimer = 0.75;
      }
    }
  }

  _updateGoalkeeper(gk, dt, diff) {
    if (this.ballOwner === gk) {
      gk.vx *= 0.8;
      gk.vz *= 0.8;
      return;
    }

    const dir = this.getAttackDir(gk.team);
    const goalX = -dir * PITCH.HALF_L;
    const target = this.getFormationTarget(gk, true);

    const ballMovingToward = this.ball.vx * dir < -4;
    const ballClose = Math.abs(this.ball.x - goalX) < 30;
    if (ballMovingToward && ballClose) {
      const tToGoal = Math.abs((gk.x - this.ball.x) / (this.ball.vx || -0.1));
      if (tToGoal > 0 && tToGoal < 1.2) {
        target.z = clamp(this.ball.z + this.ball.vz * tToGoal, -PITCH.GOAL_WIDTH / 2 - 0.5, PITCH.GOAL_WIDTH / 2 + 0.5);
      }
    }

    const dx = target.x - gk.x;
    const dz = target.z - gk.z;
    const d = Math.hypot(dx, dz);
    const maxS = (5.0 + (gk.gk / 100) * 2.8) * (ballMovingToward ? 1.25 : 0.92);
    if (d > 0.2) {
      const mv = Math.min(d, maxS * dt);
      gk.x += (dx / d) * mv;
      gk.z += (dz / d) * mv;
      gk.vx = (dx / d) * (mv / dt);
      gk.vz = (dz / d) * (mv / dt);
      gk.animPhase += dt * 7;
    } else {
      gk.vx = 0;
      gk.vz = 0;
    }
    gk.angle = Math.atan2(this.ball.z - gk.z, this.ball.x - gk.x);

    const dBall = distXZ(gk.x, gk.z, this.ball.x, this.ball.z);
    const reach = 1.65 + (gk.gk / 100) * 0.55;
    if (dBall < reach && this.ball.y < PITCH.GOAL_HEIGHT + 0.15 && this.ballOwner?.team !== gk.team) {
      const ballSpd = Math.hypot(this.ball.vx, this.ball.vz);
      if (ballSpd > 16) {
        const saveChance = clamp(0.45 + diff.gkReflex * 0.48 - (ballSpd - 16) * 0.015, 0.22, 0.90);
        if (Math.random() < saveChance) {
          gk.saveDiveTimer = 0.52;
          gk.saveDiveDir = this.ball.z >= gk.z ? 1 : -1;
          if (ballSpd > 27) {
            this.ball.vx = dir * (10 + Math.random() * 6);
            this.ball.vy = 4.2;
            this.ball.vz = (this.ball.z >= 0 ? 1 : -1) * (8 + Math.random() * 6);
            this.lastTouchPlayer = gk;
            this.lastTouchTeam = gk.team;
            if (this.sound) this.sound.kick(0.75);
            this._showTelemetry(`${gk.name} · 飞身扑救!`);
          } else {
            this.ballOwner = gk;
            this.ball.vx = 0;
            this.ball.vy = 0;
            this.ball.vz = 0;
            this.ball.y = BALL_RADIUS;
            this.lastTouchPlayer = gk;
            this.lastTouchTeam = gk.team;
            if (this.sound) this.sound.kick(0.35);
            this._showTelemetry(`${gk.name} · 稳稳抱球`);
          }
        }
      } else {
        this.ballOwner = gk;
        this.ball.y = BALL_RADIUS;
        this.lastTouchPlayer = gk;
        this.lastTouchTeam = gk.team;
      }
    }
  }

  _updateReferee(dt) {
    // Diagonal referee positioning: stays ~11m off the ball on the far side of play
    const targetX = clamp(this.ball.x * 0.85, -PITCH.HALF_L + 10, PITCH.HALF_L - 10);
    const desiredOffsetZ = this.ball.z > 0 ? -11.5 : 10.5;
    const targetZ = clamp(this.ball.z + desiredOffsetZ, -PITCH.HALF_W + 4, PITCH.HALF_W - 4);
    const dx = targetX - this.referee.x;
    const dz = targetZ - this.referee.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.2) {
      const spd = Math.min(5.6, d * 1.4);
      this.referee.vx += ((dx / d) * spd - this.referee.vx) * Math.min(1, dt * 5);
      this.referee.vz += ((dz / d) * spd - this.referee.vz) * Math.min(1, dt * 5);
    } else {
      this.referee.vx *= Math.pow(0.08, dt);
      this.referee.vz *= Math.pow(0.08, dt);
    }
    this.referee.x += this.referee.vx * dt;
    this.referee.z += this.referee.vz * dt;
    const spd = Math.hypot(this.referee.vx, this.referee.vz);
    if (spd > 0.4) this.referee.animPhase += dt * (4 + spd * 1.6);
    this.referee.angle = Math.atan2(this.ball.z - this.referee.z, this.ball.x - this.referee.x);
  }

  _startSlideTackle(p) {
    if (p.slideTimer > 0 || p.stunTimer > 0) return;
    p.slideTimer = 0.44;
    p.slideDirX = Math.cos(p.angle);
    p.slideDirZ = Math.sin(p.angle);
    p.stamina = Math.max(0, p.stamina - 8);
    this.eventsQueue.push({ type: 'slide', x: p.x, y: 0.08, z: p.z, power: 1 });
    if (this.sound) this.sound.kick(0.25);
  }

  _updateSlideTackle(p, dt) {
    p.slideTimer -= dt;
    const spd = 9.4 * (p.slideTimer / 0.44 + 0.35);
    p.vx = p.slideDirX * spd;
    p.vz = p.slideDirZ * spd;
    p.x = clamp(p.x + p.vx * dt, -PITCH.HALF_L + 0.8, PITCH.HALF_L - 0.8);
    p.z = clamp(p.z + p.vz * dt, -PITCH.HALF_W + 0.8, PITCH.HALF_W - 0.8);
    this._attemptTackle(p, 2.05);
    if (p.slideTimer <= 0) {
      p.stunTimer = 0.24;
    }
  }

  _attemptTackle(p, range = 2.0) {
    if (p.stealCooldown > 0) return false;
    const dBall = distXZ(p.x, p.z, this.ball.x, this.ball.z);
    if (dBall <= range && this.ball.y < 1.3 && this.ballOwner !== p) {
      const prev = this.ballOwner;
      if (prev && prev.team !== p.team) {
        prev.stunTimer = 0.32;
        prev.stealCooldown = 0.55;
        this.stats.tackles[p.team]++;
        this._showTelemetry(`${p.name} · 干净抢断`);
      }
      this.ballOwner = p;
      this.lastTouchPlayer = p;
      this.lastTouchTeam = p.team;
      p.stealCooldown = 0.35;
      p.kickAnim = 0.8;
      if (this.sound) this.sound.kick(0.3);
      return true;
    }
    return false;
  }

  _kickBallPass(p, tx, tz, speed, vy = 0, label = '短传', spin = 0) {
    const dx = tx - p.x;
    const dz = tz - p.z;
    const d = Math.hypot(dx, dz) || 1;
    this._kickBallRaw(p, (dx / d) * speed, vy, (dz / d) * speed, spin);
    this.stats.passes[p.team]++;
    if (p.team === 'home' && label !== '短传') {
      this._showTelemetry(`${p.name} · ${label} ${Math.round(speed * 3.1)} km/h`);
    }
  }

  _kickBallRaw(p, vx, vy, vz, spin) {
    this.ballOwner = null;
    this.ball.x = p.x + Math.cos(p.angle) * 0.72;
    this.ball.z = p.z + Math.sin(p.angle) * 0.72;
    this.ball.y = Math.max(this.ball.y, BALL_RADIUS + 0.08);
    this.ball.vx = vx;
    this.ball.vy = vy;
    this.ball.vz = vz;
    this.ball.spin = spin;
    this.lastTouchPlayer = p;
    this.lastTouchTeam = p.team;
    p.stealCooldown = 0.32;
    p.kickAnim = 1.0;
    p.kickFoot = -p.kickFoot;
    p.angle = Math.atan2(vz, vx);
    if (this.sound) {
      const power = clamp(Math.hypot(vx, vz) / 38, 0.15, 1);
      this.sound.kick(power);
    }
    if (Math.hypot(vx, vz) > 19) {
      this.eventsQueue.push({
        type: 'kick',
        x: this.ball.x,
        y: Math.max(0.1, this.ball.y),
        z: this.ball.z,
        power: clamp(Math.hypot(vx, vz) / 38, 0.4, 1.2),
      });
    }
  }

  _resolvePlayerSeparation() {
    const minD = PLAYER_RADIUS * 2.05;
    for (let i = 0; i < this.players.length; i++) {
      const a = this.players[i];
      for (let j = i + 1; j < this.players.length; j++) {
        const b = this.players[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < minD) {
          const push = (minD - d) * 0.5;
          const nx = dx / d;
          const nz = dz / d;
          a.x = clamp(a.x - nx * push, -PITCH.HALF_L + 0.6, PITCH.HALF_L - 0.6);
          a.z = clamp(a.z - nz * push, -PITCH.HALF_W + 0.6, PITCH.HALF_W - 0.6);
          b.x = clamp(b.x + nx * push, -PITCH.HALF_L + 0.6, PITCH.HALF_L - 0.6);
          b.z = clamp(b.z + nz * push, -PITCH.HALF_W + 0.6, PITCH.HALF_W - 0.6);
        }
      }
    }
  }

  _updateBallControl(dt) {
    if (this.ballOwner) {
      const p = this.ballOwner;
      const spd = Math.hypot(p.vx, p.vz);
      const tapPulse = spd > 1.2 ? Math.abs(Math.sin(p.animPhase)) * 0.24 : 0;
      const offset = p.isGK ? 0.62 : 0.85 + Math.min(0.45, spd * 0.045) + tapPulse;
      const targetX = p.x + Math.cos(p.angle) * offset;
      const targetZ = p.z + Math.sin(p.angle) * offset;
      this.ball.x += (targetX - this.ball.x) * Math.min(1, dt * 19);
      this.ball.z += (targetZ - this.ball.z) * Math.min(1, dt * 19);
      this.ball.y = BALL_RADIUS;
      this.ball.vx = p.vx;
      this.ball.vy = 0;
      this.ball.vz = p.vz;
      this.ball.spin = 0;

      for (const opp of this.players) {
        if (opp.team === p.team || opp.stealCooldown > 0 || opp.stunTimer > 0) continue;
        if (distXZ(opp.x, opp.z, this.ball.x, this.ball.z) < 1.15 && Math.random() < dt * 2.1) {
          this.ballOwner = opp;
          p.stealCooldown = 0.45;
          opp.stealCooldown = 0.35;
          this.lastTouchPlayer = opp;
          this.lastTouchTeam = opp.team;
          this.stats.tackles[opp.team]++;
          if (this.sound) this.sound.kick(0.28);
          break;
        }
      }
      return;
    }

    if (this.ball.y < 1.45) {
      for (const p of this.players) {
        if (p.stealCooldown > 0 || p.stunTimer > 0) continue;
        const d = distXZ(p.x, p.z, this.ball.x, this.ball.z);
        if (d < (p.isGK ? 1.5 : 1.18)) {
          this.ballOwner = p;
          this.lastTouchPlayer = p;
          this.lastTouchTeam = p.team;
          if (this.passReceiveTarget === p) this.passReceiveTarget = null;
          if (this.sound) this.sound.kick(0.2);
          break;
        }
      }
    }
  }

  _updateBallPhysics(dt, celebration = false) {
    if (this.ballOwner && !celebration) {
      this.ballTrail.length = 0;
      return;
    }

    const b = this.ball;
    if (Math.abs(b.spin) > 0.01) {
      const perpX = -b.vz;
      const perpZ = b.vx;
      b.vx += perpX * b.spin * dt * 1.18;
      b.vz += perpZ * b.spin * dt * 1.18;
      b.spin *= Math.pow(0.45, dt);
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
    b.vy -= GRAVITY * dt;

    if (b.y <= BALL_RADIUS) {
      b.y = BALL_RADIUS;
      if (Math.abs(b.vy) > 1.8) {
        b.vy = -b.vy * 0.54;
        b.vx *= 0.89;
        b.vz *= 0.89;
        if (this.sound && Math.abs(b.vy) > 3.2) this.sound.kick(0.18);
      } else {
        b.vy = 0;
        const friction = Math.pow(0.30, dt);
        b.vx *= friction;
        b.vz *= friction;
      }
    } else {
      const airDrag = Math.pow(0.84, dt);
      b.vx *= airDrag;
      b.vz *= airDrag;
    }

    const spd = Math.hypot(b.vx, b.vz);
    if (spd > 15.5) {
      this.ballTrail.push({ x: b.x, y: b.y, z: b.z });
      if (this.ballTrail.length > 10) this.ballTrail.shift();
    } else if (this.ballTrail.length > 0) {
      this.ballTrail.shift();
    }

    const gHalf = PITCH.GOAL_WIDTH / 2;

    if (celebration) {
      const isLeftNet = b.x < 0;
      const minX = isLeftNet ? -PITCH.HALF_L - PITCH.GOAL_DEPTH + 0.25 : PITCH.HALF_L + 0.2;
      const maxX = isLeftNet ? -PITCH.HALF_L - 0.2 : PITCH.HALF_L + PITCH.GOAL_DEPTH - 0.25;
      if (b.x < minX || b.x > maxX) {
        b.x = clamp(b.x, minX, maxX);
        b.vx *= -0.25;
      }
      if (Math.abs(b.z) > gHalf - 0.25) {
        b.z = clamp(b.z, -gHalf + 0.25, gHalf - 0.25);
        b.vz *= -0.25;
      }
      return;
    }

    // Goalposts collision
    const posts = [
      { x: -PITCH.HALF_L, z: -gHalf },
      { x: -PITCH.HALF_L, z: gHalf },
      { x: PITCH.HALF_L, z: -gHalf },
      { x: PITCH.HALF_L, z: gHalf },
    ];
    for (const post of posts) {
      const pd = distXZ(b.x, b.z, post.x, post.z);
      if (pd < BALL_RADIUS + 0.16 && b.y < PITCH.GOAL_HEIGHT) {
        const nx = (b.x - post.x) / (pd || 1);
        const nz = (b.z - post.z) / (pd || 1);
        const dot = b.vx * nx + b.vz * nz;
        b.vx = (b.vx - 2 * dot * nx) * 0.72;
        b.vz = (b.vz - 2 * dot * nz) * 0.72;
        b.x = post.x + nx * (BALL_RADIUS + 0.22);
        b.z = post.z + nz * (BALL_RADIUS + 0.22);
        if (this.sound) this.sound.postHit();
        this._showTelemetry('击中立柱!');
      }
    }

    const inGoalZ = Math.abs(b.z) < gHalf - 0.08;
    const underBar = b.y < PITCH.GOAL_HEIGHT;

    if (b.x < -PITCH.HALF_L) {
      if (inGoalZ && underBar) {
        this._onGoalScored('left');
      } else if (inGoalZ && Math.abs(b.y - PITCH.GOAL_HEIGHT) < 0.35) {
        b.vx = Math.abs(b.vx) * 0.7;
        b.vy = Math.abs(b.vy) * 0.5;
        b.x = -PITCH.HALF_L + 0.2;
        if (this.sound) this.sound.postHit();
        this._showTelemetry('击中横梁!');
      } else {
        this._onEndlineOut('left');
      }
      return;
    }

    if (b.x > PITCH.HALF_L) {
      if (inGoalZ && underBar) {
        this._onGoalScored('right');
      } else if (inGoalZ && Math.abs(b.y - PITCH.GOAL_HEIGHT) < 0.35) {
        b.vx = -Math.abs(b.vx) * 0.7;
        b.vy = Math.abs(b.vy) * 0.5;
        b.x = PITCH.HALF_L - 0.2;
        if (this.sound) this.sound.postHit();
        this._showTelemetry('击中横梁!');
      } else {
        this._onEndlineOut('right');
      }
      return;
    }

    if (Math.abs(b.z) > PITCH.HALF_W) {
      const throwTeam = this.lastTouchTeam === 'home' ? 'away' : 'home';
      const x = clamp(b.x, -PITCH.HALF_L + 2, PITCH.HALF_L - 2);
      const z = b.z < 0 ? -PITCH.HALF_W + 0.25 : PITCH.HALF_W - 0.25;
      const taker = this._findClosestOutfieldPlayer(throwTeam, x, z);
      this.state = 'THROW_IN';
      this.setPiece = { team: throwTeam, type: 'THROW_IN', x, z, taker, timer: 0 };
      const teamName = throwTeam === 'home' ? this.config.homeTeam.name : this.config.awayTeam.name;
      this._showBanner('界外球', teamName, 1.1, 'info');
      if (this.sound) this.sound.whistle('short');
    }
  }

  _onGoalScored(side) {
    const scoringTeam = (side === 'right') === (this.homeAttackDir === 1) ? 'home' : 'away';
    this.score[scoringTeam]++;
    this.lastScoringTeam = scoringTeam;

    const scorer = (this.lastShotPlayer && this.lastShotPlayer.team === scoringTeam)
      ? this.lastShotPlayer
      : (this.lastTouchPlayer && this.lastTouchPlayer.team === scoringTeam
        ? this.lastTouchPlayer
        : this.players.find((p) => p.team === scoringTeam && p.pos === 'FW'));
    const minute = this.getMinuteInt();
    this.goals.push({
      team: scoringTeam,
      name: scorer ? scorer.name : '乌龙球',
      num: scorer ? scorer.num : 0,
      minute,
    });

    for (const p of this.players) {
      if (p.team === scoringTeam) p.celebrateTimer = 2.6;
    }

    this.netRipple = { side, strength: 1.0, z: this.ball.z, y: this.ball.y };
    this.state = 'GOAL_CELEBRATION';
    this.stateTimer = 2.7;
    const teamData = scoringTeam === 'home' ? this.config.homeTeam : this.config.awayTeam;
    this.eventsQueue.push({
      type: 'goal',
      x: side === 'left' ? -PITCH.HALF_L + 1.5 : PITCH.HALF_L - 1.5,
      y: 2.8,
      z: 0,
      color: teamData.primary,
      power: 1.5,
    });
    this._showBanner('GOAL!', `${teamData.name} · ${scorer ? `${scorer.num} ${scorer.name}` : ''} ${minute}'`, 2.7, 'goal');
    if (this.sound) this.sound.goalCheer();
    this.onEvent('goal', { scoringTeam, scorer, minute });
  }

  _onEndlineOut(side) {
    const defendingTeam = (side === 'left') === (this.homeAttackDir === 1) ? 'home' : 'away';
    const attackingTeam = defendingTeam === 'home' ? 'away' : 'home';
    const isCorner = this.lastTouchTeam === defendingTeam;

    if (isCorner) {
      this.stats.corners[attackingTeam]++;
      const x = side === 'left' ? -PITCH.HALF_L + 0.6 : PITCH.HALF_L - 0.6;
      const z = this.ball.z < 0 ? -PITCH.HALF_W + 0.6 : PITCH.HALF_W - 0.6;
      const taker = this._findClosestOutfieldPlayer(attackingTeam, x, z);
      this.state = 'CORNER';
      this.setPiece = { team: attackingTeam, type: 'CORNER', x, z, taker, timer: 0 };
      const teamName = attackingTeam === 'home' ? this.config.homeTeam.name : this.config.awayTeam.name;
      this._showBanner('角球', teamName, 1.2, 'info');
    } else {
      const x = side === 'left' ? -PITCH.HALF_L + 5.5 : PITCH.HALF_L - 5.5;
      const z = 0;
      const gk = this.players.find((p) => p.team === defendingTeam && p.isGK);
      this.state = 'GOAL_KICK';
      this.setPiece = { team: defendingTeam, type: 'GOAL_KICK', x, z, taker: gk, timer: 0 };
      const teamName = defendingTeam === 'home' ? this.config.homeTeam.name : this.config.awayTeam.name;
      this._showBanner('门球', teamName, 1.1, 'info');
    }
    if (this.sound) this.sound.whistle('short');
  }

  _findClosestOutfieldPlayer(team, x, z) {
    let best = null;
    let bestD = Infinity;
    for (const p of this.players) {
      if (p.team !== team || p.isGK) continue;
      const d = distXZ(p.x, p.z, x, z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }
}
