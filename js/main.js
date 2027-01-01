import { TEAMS } from './teams.js';
import { SoundEngine } from './audio.js';
import { InputManager } from './input.js';
import { MatchEngine } from './engine.js';
import { PitchRenderer3D } from './renderer3d.js';

const $ = (id) => document.getElementById(id);

const sound = new SoundEngine();
const input = new InputManager();
const renderer = new PitchRenderer3D($('gameCanvas'), $('overlayCanvas'), $('radarCanvas'));

let screen = 'MENU'; // MENU | PLAYING | PAUSED | HALFTIME | FULLTIME
let homeIdx = 0; // 赤港
let awayIdx = 1; // 蓝崖

const engine = new MatchEngine(sound, (evt) => {
  if (screen === 'MENU') {
    // Background AI demo auto-restarts at halftime/fulltime
    if (evt === 'halftime') engine.startSecondHalf();
    if (evt === 'fulltime') startDemoBackground();
    return;
  }
  if (evt === 'halftime') {
    screen = 'HALFTIME';
    showStatsModal(false);
  } else if (evt === 'fulltime') {
    screen = 'FULLTIME';
    showStatsModal(true);
  }
});

function getSelectedConfig(overrideMode = null) {
  return {
    homeTeam: TEAMS[homeIdx],
    awayTeam: TEAMS[awayIdx],
    homeFormation: $('homeFormation').value,
    awayFormation: $('awayFormation').value,
    durationMinutes: Number($('selDuration').value) || 3,
    difficulty: $('selDifficulty').value,
    lighting: $('selLighting').value,
    mode: overrideMode || $('selMode').value,
  };
}

function updateMenuTeamsUI() {
  const h = TEAMS[homeIdx];
  const a = TEAMS[awayIdx];

  $('homeBadge').textContent = h.short;
  $('homeBadge').style.background = h.primary;
  $('homeName').textContent = h.name;
  $('homeStars').textContent = h.stars;
  $('homeStadium').textContent = h.stadium;
  $('homeFormation').value = h.defaultFormation;

  $('awayBadge').textContent = a.short;
  $('awayBadge').style.background = a.primary;
  $('awayName').textContent = a.name;
  $('awayStars').textContent = a.stars;
  $('awayStadium').textContent = a.stadium;
  $('awayFormation').value = a.defaultFormation;

  if (screen === 'MENU') {
    startDemoBackground();
  }
}

function startDemoBackground() {
  engine.setupMatch(getSelectedConfig('spectate'));
  engine.stateTimer = 0.2;
}

function startMatch(overrideMode = null) {
  sound.unlock();
  sound.uiClick(true);
  const cfg = getSelectedConfig(overrideMode);
  engine.setupMatch(cfg);
  $('pauseFormation').value = cfg.homeFormation;

  screen = 'PLAYING';
  $('menuOverlay').classList.add('hidden');
  $('pauseOverlay').classList.add('hidden');
  $('statsOverlay').classList.add('hidden');
  $('hud').classList.remove('hidden');

  // Update static team branding on HUD
  $('hudHomeName').textContent = cfg.homeTeam.name;
  $('hudAwayName').textContent = cfg.awayTeam.name;
  $('hudHomeSwatch').style.background = cfg.homeTeam.primary;
  $('hudAwaySwatch').style.background = cfg.awayTeam.primary;
  $('hudP1Color').style.background = cfg.homeTeam.primary;
  $('hudP2Color').style.background = cfg.awayTeam.primary;

  syncHUD();
}

function togglePause() {
  if (screen === 'PLAYING') {
    screen = 'PAUSED';
    $('pauseOverlay').classList.remove('hidden');
    sound.uiClick(false);
  } else if (screen === 'PAUSED') {
    screen = 'PLAYING';
    $('pauseOverlay').classList.add('hidden');
    sound.uiClick(false);
  }
}

function goToMenu() {
  sound.uiClick(false);
  screen = 'MENU';
  $('hud').classList.add('hidden');
  $('pauseOverlay').classList.add('hidden');
  $('statsOverlay').classList.add('hidden');
  $('menuOverlay').classList.remove('hidden');
  startDemoBackground();
}

function showStatsModal(isFullTime) {
  const h = engine.config.homeTeam;
  const a = engine.config.awayTeam;
  $('statsHeading').innerHTML = isFullTime
    ? '全场结束 <span>FULL TIME</span>'
    : '半场结束 <span>HALF TIME</span>';

  $('stHomeName').textContent = h.name;
  $('stAwayName').textContent = a.name;
  $('stHomeSwatch').style.background = h.primary;
  $('stAwaySwatch').style.background = a.primary;
  $('stHomeScore').textContent = engine.score.home;
  $('stAwayScore').textContent = engine.score.away;

  const scorersEl = $('statsScorers');
  scorersEl.innerHTML = '';
  if (engine.goals.length === 0) {
    scorersEl.innerHTML = '<span style="color:#94a3b8">暂无进球</span>';
  } else {
    engine.goals.forEach((g) => {
      const pill = document.createElement('span');
      pill.className = 'scorer-pill';
      const club = g.team === 'home' ? h.name : a.name;
      pill.textContent = `⚽ ${club} ${g.name} ${g.minute}'`;
      scorersEl.appendChild(pill);
    });
  }

  const poss = engine.getPossessionPct();
  $('stPossH').textContent = `${poss.home}%`;
  $('stPossA').textContent = `${poss.away}%`;
  $('stShotsH').textContent = engine.stats.shots.home;
  $('stShotsA').textContent = engine.stats.shots.away;
  $('stOnTargetH').textContent = engine.stats.onTarget.home;
  $('stOnTargetA').textContent = engine.stats.onTarget.away;
  $('stPassesH').textContent = engine.stats.passes.home;
  $('stPassesA').textContent = engine.stats.passes.away;
  $('stTacklesH').textContent = engine.stats.tackles.home;
  $('stTacklesA').textContent = engine.stats.tackles.away;
  $('stCornersH').textContent = engine.stats.corners.home;
  $('stCornersA').textContent = engine.stats.corners.away;

  $('stPrimaryZh').textContent = isFullTime ? '再来一场' : '开始下半场';
  $('stPrimaryEn').textContent = isFullTime ? 'REMATCH' : 'SECOND HALF';
  $('statsOverlay').classList.remove('hidden');
}

function syncHUD() {
  $('hudHalf').textContent = engine.half === 1 ? '1ST' : '2ND';
  $('hudClock').textContent = engine.getClockDisplay();
  $('hudHomeScore').textContent = engine.score.home;
  $('hudAwayScore').textContent = engine.score.away;

  const p1 = engine.activeHomePlayer;
  if (p1) {
    $('hudP1Pos').textContent = p1.pos;
    $('hudP1Pos').className = `pos-pill pos-${p1.pos}`;
    $('hudP1Num').textContent = p1.num;
    $('hudP1Name').textContent = p1.name;
    const stam = Math.round(p1.stamina);
    $('hudP1Stamina').style.width = `${stam}%`;
    $('hudP1Stamina').style.background = stam < 30 ? '#ef4444' : stam < 55 ? '#f59e0b' : 'linear-gradient(90deg, #22c55e, #84cc16)';
  }

  const p2 = engine.activeAwayPlayer;
  if (p2) {
    $('hudP2Pos').textContent = p2.pos;
    $('hudP2Pos').className = `pos-pill pos-${p2.pos}`;
    $('hudP2Num').textContent = p2.num;
    $('hudP2Name').textContent = p2.name;
    $('hudP2Stamina').style.width = `${Math.round(p2.stamina)}%`;
  }

  const mentLabels = { '-1': '防守', 0: '平衡', 1: '进攻' };
  $('hudMentality').textContent = mentLabels[engine.mentality] || '平衡';

  // Telemetry toast
  const toast = $('telemetryToast');
  if (engine.telemetry && engine.telemetry.timer > 0) {
    toast.textContent = engine.telemetry.text;
    toast.classList.remove('hidden');
  } else {
    toast.classList.add('hidden');
  }

  // Center banner
  const banner = $('eventBanner');
  if (engine.banner && engine.banner.timer > 0 && screen === 'PLAYING') {
    $('bannerTitle').textContent = engine.banner.text;
    $('bannerSub').textContent = engine.banner.sub || '';
    banner.classList.toggle('goal-style', engine.banner.kind === 'goal');
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

// Wire Menu Buttons
$('homePrev').addEventListener('click', () => {
  sound.unlock(); sound.uiClick();
  homeIdx = (homeIdx - 1 + TEAMS.length) % TEAMS.length;
  if (homeIdx === awayIdx) homeIdx = (homeIdx - 1 + TEAMS.length) % TEAMS.length;
  updateMenuTeamsUI();
});
$('homeNext').addEventListener('click', () => {
  sound.unlock(); sound.uiClick();
  homeIdx = (homeIdx + 1) % TEAMS.length;
  if (homeIdx === awayIdx) homeIdx = (homeIdx + 1) % TEAMS.length;
  updateMenuTeamsUI();
});
$('awayPrev').addEventListener('click', () => {
  sound.unlock(); sound.uiClick();
  awayIdx = (awayIdx - 1 + TEAMS.length) % TEAMS.length;
  if (awayIdx === homeIdx) awayIdx = (awayIdx - 1 + TEAMS.length) % TEAMS.length;
  updateMenuTeamsUI();
});
$('awayNext').addEventListener('click', () => {
  sound.unlock(); sound.uiClick();
  awayIdx = (awayIdx + 1) % TEAMS.length;
  if (awayIdx === homeIdx) awayIdx = (awayIdx + 1) % TEAMS.length;
  updateMenuTeamsUI();
});

$('selLighting').addEventListener('change', () => {
  engine.config.lighting = $('selLighting').value;
});

$('btnKickOff').addEventListener('click', () => startMatch());
$('btnSpectateQuick').addEventListener('click', () => startMatch('spectate'));

// Wire HUD & Modal Buttons
$('btnPause').addEventListener('click', togglePause);
$('btnResume').addEventListener('click', togglePause);
$('btnRestart').addEventListener('click', () => startMatch());
$('btnQuit').addEventListener('click', goToMenu);
$('btnZoom').addEventListener('click', () => {
  const label = renderer.cycleCamera();
  $('btnZoom').textContent = label;
});
$('btnMute').addEventListener('click', () => {
  sound.unlock();
  const muted = sound.toggleMute();
  $('btnMute').textContent = muted ? '音效 关' : '音效 开';
});
$('btnFullscreen').addEventListener('click', toggleFullscreen);
$('btnMentality').addEventListener('click', () => {
  engine.cycleMentality();
  syncHUD();
});
$('pauseFormation').addEventListener('change', (e) => {
  engine.setFormation('home', e.target.value);
});
$('btnStatsPrimary').addEventListener('click', () => {
  sound.unlock();
  sound.uiClick(true);
  if (screen === 'HALFTIME') {
    $('statsOverlay').classList.add('hidden');
    screen = 'PLAYING';
    engine.startSecondHalf();
  } else {
    startMatch();
  }
});
$('btnStatsMenu').addEventListener('click', goToMenu);

// Quick Enter key to start from Menu
window.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && screen === 'MENU') {
    e.preventDefault();
    startMatch();
  }
});

window.addEventListener('resize', () => renderer.resize());

// Initialize
updateMenuTeamsUI();

// Fixed-timestep friendly animation loop
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  // Global utility shortcuts
  if (input.consumePress('fullscreen')) toggleFullscreen();
  if (input.consumePress('mute')) {
    sound.unlock();
    const muted = sound.toggleMute();
    $('btnMute').textContent = muted ? '音效 关' : '音效 开';
  }
  if (input.consumePress('zoom')) {
    const label = renderer.cycleCamera();
    $('btnZoom').textContent = label;
  }
  if (input.consumePress('pause') && (screen === 'PLAYING' || screen === 'PAUSED')) {
    togglePause();
  }

  if (screen === 'PLAYING' || screen === 'MENU') {
    input.update(dt);
    engine.update(dt, screen === 'PLAYING' ? input : null);
    input.endFrame();
  } else {
    input.endFrame();
  }

  const charge = screen === 'PLAYING' ? input.getActiveCharge() : null;
  renderer.render(engine, dt, charge);

  if (screen === 'PLAYING') {
    syncHUD();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
