import { menuData } from "./data.js";
import { MinigameOnline } from "./minigame-online.js";
import { getSupabaseClient } from "./supabase-client.js";

const SECONDS_PER_QUESTION = 15;
const POINTS_PER_ANSWER = 100;
const SPEED_BONUS_PER_SECOND = 5;
const OBSTACLES_PER_LANDMARK = 5;
const RUNNER_SKIN_IDS = new Set([
  "skin-sage",
  "skin-river",
  "skin-sunset",
  "skin-lotus",
  "skin-gold",
]);
const RUNNER_CHARACTER_IDS = new Set([
  "character-reader",
  "character-explorer",
  "character-poet",
  "character-bamboo",
  "character-lotus",
  "character-starlight",
]);
const GAME_MODES = {
  world: {
    name: "Thế giới văn học 3D",
    action: "Đi theo đường mòn, quan sát địa danh và khám phá các miền trong trang văn.",
  },
  football: {
    name: "Đá bóng luân lưu",
    action: "Canh hướng bóng và thời điểm sút.",
  },
  "table-tennis": {
    name: "Bóng bàn trí nhớ",
    action: "Đỡ bóng đúng nhịp hoặc để bóng lạc đề trôi qua.",
  },
  basketball: {
    name: "Ném rổ địa danh",
    action: "Kéo bóng và thả vào chiếc rổ phù hợp.",
  },
  "wood-stack": {
    name: "Xếp gỗ tháp chữ",
    action: "Canh khối gỗ đang chạy rồi thả lên tháp.",
  },
  obstacle: {
    name: "Vượt ải trang văn",
    action: "Chạy liên tục, nhảy qua bụi tre và cúi né chim bay.",
  },
};

const modeList = document.getElementById("mode-list");
const playPanel = document.getElementById("play-panel");
const resultPanel = document.getElementById("result-panel");
const backToModesButton = document.getElementById("back-to-modes");
const restartButton = document.getElementById("restart-button");
const resultTitle = document.getElementById("result-title");
const modeLabel = document.getElementById("mode-label");
const sceneTitle = document.getElementById("scene-title");
const gameScene = document.getElementById("game-scene");
const gameControls = document.getElementById("game-controls");
const questionCount = document.getElementById("question-count");
const scoreDisplay = document.getElementById("score-display");
const progressTrack = document.querySelector(".progress-track");
const progressBar = document.getElementById("progress-bar");
const timerDisplay = document.getElementById("timer-display");
const questionText = document.getElementById("question-text");
const answerFeedback = document.getElementById("answer-feedback");
const finalScore = document.getElementById("final-score");
const resultMessage = document.getElementById("result-message");
const submissionStatus = document.getElementById("submission-status");
const pointsRewardStatus = document.getElementById("points-reward-status");
const authStatus = document.getElementById("auth-status");
const leaderboardMode = document.getElementById("leaderboard-mode");
const leaderboardStatus = document.getElementById("leaderboard-status");
const leaderboardList = document.getElementById("leaderboard-list");
const leaderboardSignin = document.getElementById("leaderboard-signin");
const onlineLobby = document.getElementById("online-lobby");
const onlineCount = document.getElementById("online-count");
const onlinePlayerList = document.getElementById("online-player-list");
const matchMode = document.getElementById("match-mode");
const joinMatchButton = document.getElementById("join-match-button");
const cancelMatchButton = document.getElementById("cancel-match-button");
const matchmakingStatus = document.getElementById("matchmaking-status");
const opponentStatus = document.getElementById("opponent-status");
const matchResultStatus = document.getElementById("match-result-status");
const backToModesFromResultButton = document.getElementById("back-to-modes-from-result");
const worldScreen = document.getElementById("world-screen");
const worldGameMount = document.getElementById("world-game-mount");
const worldNotificationsButton = document.getElementById("world-notifications-button");
const worldNotifications = document.getElementById("world-notifications");
const worldNotificationsClose = document.getElementById("world-notifications-close");
const worldNotificationBadge = document.getElementById("world-notification-badge");
const worldFullscreenButton = document.getElementById("world-fullscreen-button");
const exitWorldButton = document.getElementById("exit-world-button");
const worldLeaderboardList = document.getElementById("world-leaderboard-list");
const worldLeaderboardStatus = document.getElementById("world-leaderboard-status");
const worldLocationName = document.getElementById("world-location-name");
const worldLocationLink = document.getElementById("world-location-link");
const worldLocationAction = document.getElementById("world-location-action");

const placeNames = [
  ...new Set(
    menuData.flatMap((grade) =>
      grade.works.flatMap((work) => work.places.map((place) => place.name)),
    ),
  ),
];

function getRunnerLandmarkPageUrl(placeUrl) {
  if (typeof placeUrl !== "string") return null;
  if (placeUrl.startsWith("./html/")) {
    return new URL(
      placeUrl.slice("./html/".length),
      new URL("../html/", import.meta.url),
    ).href;
  }
  if (placeUrl.startsWith("/dia-danh/")) {
    const pageUrl = new URL(placeUrl, import.meta.url);
    return pageUrl.origin === new URL(import.meta.url).origin &&
      pageUrl.pathname.startsWith("/dia-danh/")
      ? pageUrl.href
      : null;
  }
  return null;
}

const runnerLocations = [
  ...new Map(
    menuData.flatMap((grade) =>
      grade.works.flatMap((work) =>
        work.places.map((place) => [
          place.name,
          {
            name: place.name,
            terrain: getTerrainForPlace(place.name),
            pageUrl: getRunnerLandmarkPageUrl(place.url),
            workName: work.name,
            grade: grade.grade,
          },
        ]),
      ),
    ),
  ).values(),
];

const workQuestions = menuData.flatMap((grade) =>
  grade.works
    .filter((work) => work.places.length > 0)
    .map((work) => ({
      grade: grade.grade,
      work: work.name,
      places: [...new Map(work.places.map((place) => [place.name, place])).values()],
    })),
);

let supabase = null;
let currentUser = null;
let onlineClient = null;
let equippedSkinId = null;
let equippedCharacterId = null;
let studioSessionPromise = null;
let activeMatch = null;
let selectedMode = "world";
let questions = [];
let currentQuestionIndex = 0;
let roundNumber = 0;
let score = 0;
let remainingSeconds = SECONDS_PER_QUESTION;
let correctStreak = 0;
let timerId;
let mechanicIntervalId;
let mechanicTimeoutId;
let roundAdvanceTimeoutId;
let immersiveModulePromise;
let activeImmersiveScene;
let runnerFrameId;
let runnerDuckTimeoutId;
let runnerLandmarkBag = [];
let runnerLandmarkIndex = 0;
let runnerLastLocation = null;
const runnerLandmarkPhotoRequests = new Map();
let runnerObstacles = [];
let runnerDistance = 0;
let runnerClearedObstacles = 0;
let tower = { left: 18, width: 64, blocks: [] };
let movingBlockLeft = 0;
let movingBlockDirection = 1;
let answered = false;
let matchRandom = null;
let currentRoundRandom = Math.random;
let runnerRandom = Math.random;
let progressBroadcastIntervalId;
let gameHasEnded = false;

function disposeImmersiveScene() {
  activeImmersiveScene?.dispose();
  activeImmersiveScene = null;
}

async function loadImmersiveScene(scene, mount) {
  const mode = selectedMode;
  try {
    immersiveModulePromise ??= import("./game-3d.js?v=immersive-3d-20261209").catch(
      (error) => {
        immersiveModulePromise = null;
        throw error;
      },
    );
    const { createImmersiveScene } = await immersiveModulePromise;
    if (!mount.isConnected || selectedMode !== mode) return;

    activeImmersiveScene = createImmersiveScene({
      container: mount,
      mode,
      getState: () => ({
        score,
        question: questions[currentQuestionIndex],
        landmarks: runnerLocations,
        character: equippedCharacterId || "character-reader",
        aimIndex: Number(
          gameControls.querySelector('input[type="range"]')?.value || 0,
        ),
        tower,
        movingBlockLeft,
      }),
    });
    scene.classList.add("has-3d-scene");
  } catch (error) {
    console.error("[Minigame] Could not initialize the 3D scene.", error);
    gameControls.prepend(
      createSceneItem(
        "game-control-hint immersive-fallback",
        "Không tải được cảnh 3D; đang dùng chế độ hiển thị dự phòng.",
      ),
    );
  }
}

function createSeededRandom(seed) {
  let state = Number(seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random = Math.random) {
  const shuffledItems = [...items];
  for (let index = shuffledItems.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffledItems[index], shuffledItems[swapIndex]] = [
      shuffledItems[swapIndex],
      shuffledItems[index],
    ];
  }
  return shuffledItems;
}

function getTerrainForPlace(name) {
  const normalizedName = name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/g, "d")
    .toLowerCase();

  if (/\b(song|bien|vung|con|ho|cua|kenh|rach)\b/.test(normalizedName)) {
    return "river";
  }
  if (/\b(nui|son|deo|tay bac|lam son|cao nguyen)\b/.test(normalizedName)) {
    return "mountain";
  }
  if (/\b(thanh|do|ha noi|sai gon|thang long|pho|kinh)\b/.test(normalizedName)) {
    return "city";
  }
  if (/\b(rung|vuon|tram|miet vuon|ca mau)\b/.test(normalizedName)) {
    return "forest";
  }
  return "field";
}

function nextRunnerLocation() {
  if (runnerLandmarkIndex >= runnerLandmarkBag.length) {
    runnerLandmarkBag = shuffle(runnerLocations, matchRandom || Math.random);
    runnerLandmarkIndex = 0;
    if (
      runnerLandmarkBag.length > 1 &&
      runnerLandmarkBag[0].name === runnerLastLocation
    ) {
      [runnerLandmarkBag[0], runnerLandmarkBag[1]] = [
        runnerLandmarkBag[1],
        runnerLandmarkBag[0],
      ];
    }
  }

  const location = runnerLandmarkBag[runnerLandmarkIndex];
  runnerLandmarkIndex += 1;
  runnerLastLocation = location.name;
  return location;
}

function createQuestion(workEntry, random = Math.random) {
  const correctPlace =
    workEntry.places[Math.floor(random() * workEntry.places.length)];
  const distractors = shuffle(
    placeNames.filter(
      (name) => !workEntry.places.some((place) => place.name === name),
    ),
    random,
  ).slice(0, 3);

  return {
    ...workEntry,
    correctPlace,
    options: shuffle(
      [correctPlace, ...distractors.map((name) => ({ name }))],
      random,
    ),
  };
}

function createQuestionDeck(seed) {
  const random = createSeededRandom(seed);
  return shuffle(workQuestions, random).map((workEntry) =>
    createQuestion(workEntry, random),
  );
}

function updateScore() {
  scoreDisplay.textContent = `Điểm: ${score}`;
}

function updateTimer() {
  timerDisplay.textContent = String(remainingSeconds);
  timerDisplay.classList.toggle("is-urgent", remainingSeconds <= 5);
}

function stopTimer() {
  window.clearInterval(timerId);
  timerId = undefined;
}

function getRunnerLandmarkPhoto(location) {
  if (!location.pageUrl) return Promise.resolve(null);
  if (!runnerLandmarkPhotoRequests.has(location.pageUrl)) {
    const request = fetch(location.pageUrl, {
      cache: "force-cache",
      credentials: "same-origin",
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Landmark page returned HTTP ${response.status}`);
        }
        return response.text();
      })
      .then((html) => {
        const page = new DOMParser().parseFromString(html, "text/html");
        for (const image of page.querySelectorAll("img[src]")) {
          const source = image.getAttribute("src");
          if (!source) continue;

          const imageUrl = new URL(source, location.pageUrl);
          const normalizedPath = decodeURIComponent(imageUrl.pathname)
            .normalize("NFD")
            .replace(/\p{Diacritic}/gu, "")
            .toLowerCase();
          if (
            imageUrl.origin === window.location.origin &&
            normalizedPath.includes("/hinh nckh 10-11-12/") &&
            /\.(?:avif|jpe?g|png|webp)$/i.test(imageUrl.pathname)
          ) {
            return imageUrl.href;
          }
        }
        return null;
      });
    runnerLandmarkPhotoRequests.set(location.pageUrl, request);
  }
  return runnerLandmarkPhotoRequests.get(location.pageUrl);
}

function setRunnerLandmarkBackdrop(course, location) {
  course.dataset.landmark = location.name;
  course.dataset.terrain = location.terrain;
  const backdrop = course.querySelector(".course-landmark-background");
  backdrop.classList.remove("is-loaded");
  backdrop.removeAttribute("src");

  void getRunnerLandmarkPhoto(location)
    .then((source) => {
      if (!course.isConnected || course.dataset.landmark !== location.name) return;
      if (!source) {
        console.warn(`No local landmark photo found for "${location.name}".`);
        return;
      }

      backdrop.onload = () => {
        if (course.dataset.landmark === location.name) {
          backdrop.classList.add("is-loaded");
        }
      };
      backdrop.onerror = () => {
        if (course.dataset.landmark === location.name) {
          console.warn(`Could not load the landmark photo for "${location.name}".`);
        }
      };
      backdrop.src = source;
    })
    .catch((error) => {
      console.warn(`Could not find a landmark photo for "${location.name}".`, error);
    });
}

function stopMechanics() {
  window.clearInterval(mechanicIntervalId);
  window.clearTimeout(mechanicTimeoutId);
  window.clearTimeout(roundAdvanceTimeoutId);
  window.clearTimeout(runnerDuckTimeoutId);
  window.cancelAnimationFrame(runnerFrameId);
  mechanicIntervalId = undefined;
  mechanicTimeoutId = undefined;
  roundAdvanceTimeoutId = undefined;
  runnerDuckTimeoutId = undefined;
  runnerFrameId = undefined;
  runnerObstacles.forEach(({ element }) => element.remove());
  runnerObstacles = [];
}

function updateRunnerMilestone(course, sign) {
  runnerClearedObstacles += 1;
  questionCount.textContent =
    `Đã vượt ${
      runnerClearedObstacles % OBSTACLES_PER_LANDMARK || OBSTACLES_PER_LANDMARK
    }` +
    `/${OBSTACLES_PER_LANDMARK} chướng ngại vật · Địa danh kế tiếp sắp mở ra`;

  if (runnerClearedObstacles % OBSTACLES_PER_LANDMARK !== 0) return;

  const location = nextRunnerLocation();
  setRunnerLandmarkBackdrop(course, location);
  sign.textContent = `Chặng mới: ${location.name}`;
  sign.hidden = false;
  sign.classList.remove("course-sign-arrive");
  void sign.offsetWidth;
  sign.classList.add("course-sign-arrive");
  questionCount.textContent =
    `Địa danh mới: ${location.name} · Vượt thêm ${OBSTACLES_PER_LANDMARK}` +
    " chướng ngại vật để khám phá tiếp";
}

function startTimer() {
  stopTimer();
  remainingSeconds = SECONDS_PER_QUESTION;
  updateTimer();

  timerId = window.setInterval(() => {
    remainingSeconds -= 1;
    updateTimer();
    if (remainingSeconds <= 0) {
      stopTimer();
      finishAttempt(false, "Hết giờ! Lượt chơi kết thúc.");
    }
  }, 1000);
}

function createSceneItem(className, text) {
  const item = document.createElement("span");
  item.className = className;
  item.textContent = text;
  return item;
}

function makeButton(label, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
}

function getSceneFraction(element) {
  const sceneRect = gameScene.querySelector(".scene-visual").getBoundingClientRect();
  const itemRect = element.getBoundingClientRect();
  return (itemRect.left + itemRect.width / 2 - sceneRect.left) / sceneRect.width;
}

function getRelativeFraction(element, container) {
  const containerRect = container.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  return (elementRect.left + elementRect.width / 2 - containerRect.left) / containerRect.width;
}

function renderScene() {
  disposeImmersiveScene();
  const scene = document.createElement("div");
  scene.className = `scene-visual scene-${selectedMode}`;
  const detail = document.createElement("p");
  detail.className = "scene-detail";
  detail.textContent = GAME_MODES[selectedMode].action;
  scene.append(detail);
  const usesThreeScene = selectedMode !== "obstacle";
  const threeMount = usesThreeScene ? document.createElement("div") : null;
  if (threeMount) {
    threeMount.className = "three-scene-mount";
    threeMount.setAttribute("aria-hidden", "true");
    scene.append(threeMount);
  }
  gameControls.replaceChildren();

  if (selectedMode === "football") {
    const goal = document.createElement("div");
    goal.className = "goal-frame";
    questions[currentQuestionIndex].options.forEach((place, index) => {
      const zone = createSceneItem("goal-zone", place.name);
      zone.dataset.zone = String(index);
      goal.append(zone);
    });
    goal.append(createSceneItem("goalkeeper", "🧤"));
    scene.append(goal);

    const meter = document.createElement("div");
    meter.className = "kick-meter";
    meter.append(
      createSceneItem("kick-meter-target", ""),
      createSceneItem("kick-meter-marker", ""),
    );
    scene.append(meter);

    const aimLabel = document.createElement("label");
    aimLabel.className = "game-control-label";
    aimLabel.textContent = "Hướng sút";
    const aim = document.createElement("input");
    aim.type = "range";
    aim.min = "0";
    aim.max = String(questions[currentQuestionIndex].options.length - 1);
    aim.step = "1";
    aim.value = "0";
    aim.setAttribute("aria-label", "Điều chỉnh hướng sút");
    aimLabel.append(aim);
    gameControls.append(
      aimLabel,
      makeButton("Sút bóng", "game-button", () => {
        const marker = meter.querySelector(".kick-meter-marker");
        const markerPosition = getRelativeFraction(marker, meter);
        const correctIndex = questions[currentQuestionIndex].options.findIndex(
          (place) => place.name === questions[currentQuestionIndex].correctPlace.name,
        );
        const aimedCorrectly = Number(aim.value) === correctIndex;
        const timedCorrectly = markerPosition >= 0.4 && markerPosition <= 0.6;
        activeImmersiveScene?.act({
          type: "kick",
          targetIndex: Number(aim.value),
          success: aimedCorrectly && timedCorrectly,
        });
        finishAttempt(
          aimedCorrectly && timedCorrectly,
          aimedCorrectly && timedCorrectly
            ? "Vào lưới! Bạn canh hướng và thời điểm rất chuẩn."
            : "Cú sút chưa trúng đích. Cần chọn đúng hướng và canh kim vào vùng xanh.",
        );
      }),
    );
    aim.addEventListener("input", () => {
      goal.querySelectorAll(".goal-zone").forEach((zone, index) => {
        zone.classList.toggle("is-aimed", index === Number(aim.value));
      });
    });
    aim.dispatchEvent(new Event("input"));
  } else if (selectedMode === "table-tennis") {
    const question = questions[currentQuestionIndex];
    const ballPlace = question.options[
      Math.floor(currentRoundRandom() * question.options.length)
    ];
    const ball = createSceneItem("rally-ball", ballPlace.name);
    const belongsToWork = question.places.some(
      (place) => place.name === ballPlace.name,
    );
    scene.append(
      createSceneItem("ping-paddle", "🏓"),
      createSceneItem("ping-net", ""),
      ball,
      createSceneItem("ping-rival", "🏓"),
    );

    const handleRally = (action) => {
      const position = getSceneFraction(ball);
      if (position < 0.58) {
        answerFeedback.textContent = "Bóng chưa tới vợt — chờ thêm một nhịp.";
        return;
      }
      if (position > 0.9) {
        finishAttempt(false, "Bóng đã qua vợt mất rồi!");
        return;
      }
      const expectedAction = belongsToWork ? "hit" : "let";
      const succeeded = action === expectedAction;
      activeImmersiveScene?.act({ type: "rally", action });
      const text = belongsToWork
        ? "Đỡ bóng chính xác, địa danh này thuộc tác phẩm!"
        : "Để bóng lạc đề trôi qua — giữ được nhịp rally!";
      finishAttempt(
        succeeded,
        succeeded ? text : "Sai nhịp! Hãy nhận diện địa danh rồi quyết định đỡ hay bỏ qua.",
      );
    };

    gameControls.append(
      makeButton("Đỡ bóng · Space", "game-button", () => handleRally("hit")),
      makeButton("Bỏ qua · Enter", "game-button secondary-game-button", () =>
        handleRally("let"),
      ),
    );
    mechanicTimeoutId = window.setTimeout(
      () => finishAttempt(false, "Bóng vụt qua mất rồi!"),
      5600,
    );
  } else if (selectedMode === "basketball") {
    const question = questions[currentQuestionIndex];
    const hoops = document.createElement("div");
    hoops.className = "basket-hoops";
    question.options.forEach((place) => {
      const hoop = document.createElement("button");
      hoop.type = "button";
      hoop.className = "basket-target";
      hoop.dataset.place = place.name;
      hoop.append(
        createSceneItem("basket-ring", "◯"),
        createSceneItem("basket-label", place.name),
      );
      hoops.append(hoop);
    });
    const ball = createSceneItem("shoot-ball", "🏀");
    ball.setAttribute("role", "img");
    ball.setAttribute("aria-label", "Kéo quả bóng vào rổ");
    scene.append(hoops, ball);

    let dragging = false;
    let dragStart = null;
    let keyboardAim = 0;
    const updateKeyboardAim = () => {
      hoops.querySelectorAll(".basket-target").forEach((target, index) => {
        target.classList.toggle("is-aimed", index === keyboardAim);
      });
    };
    updateKeyboardAim();
    hoops.addEventListener("click", (event) => {
      const target = event.target.closest(".basket-target");
      if (!target || answered) return;
      const targetIndex = [...hoops.querySelectorAll(".basket-target")].indexOf(target);
      activeImmersiveScene?.act({
        type: "shot",
        targetIndex,
        success: target.dataset.place === question.correctPlace.name,
      });
      finishAttempt(
        target.dataset.place === question.correctPlace.name,
        target.dataset.place === question.correctPlace.name
          ? "Bóng vào rổ! Cú ném đã đến đúng địa danh."
          : "Bóng chạm vành hoặc vào nhầm rổ.",
      );
    });
    scene.addEventListener("pointerdown", (event) => {
      if (answered || !event.target.closest(".shoot-ball")) return;
      event.preventDefault();
      dragging = true;
      dragStart = { x: event.clientX, y: event.clientY };
      ball.classList.add("is-dragging");
      ball.setPointerCapture(event.pointerId);
    });
    scene.addEventListener("pointermove", (event) => {
      if (!dragging || answered) return;
      const bounds = scene.getBoundingClientRect();
      ball.style.left = `${event.clientX - bounds.left - 24}px`;
      ball.style.top = `${event.clientY - bounds.top - 24}px`;
    });
    scene.addEventListener("pointerup", (event) => {
      if (!dragging || answered) return;
      dragging = false;
      const dragDistance = Math.hypot(
        event.clientX - dragStart.x,
        event.clientY - dragStart.y,
      );
      const target = [...hoops.querySelectorAll(".basket-target")].find((hoop) => {
        const bounds = hoop.getBoundingClientRect();
        return (
          event.clientX >= bounds.left &&
          event.clientX <= bounds.right &&
          event.clientY >= bounds.top &&
          event.clientY <= bounds.bottom
        );
      });
      if (!target) {
        activeImmersiveScene?.act({ type: "shot", targetIndex: -1, success: false });
        finishAttempt(false, "Bóng chưa vào rổ — hãy kéo thẳng tới một chiếc rổ.");
        return;
      }
      const targetIndex = [...hoops.querySelectorAll(".basket-target")].indexOf(target);
      const succeeded =
        target.dataset.place === question.correctPlace.name &&
        dragDistance >= 55;
      activeImmersiveScene?.act({ type: "shot", targetIndex, success: succeeded });
      finishAttempt(
        succeeded,
        succeeded
          ? "Bóng vào rổ! Cú ném đã đến đúng địa danh."
          : dragDistance < 55
            ? "Cú kéo quá ngắn — đưa bóng lên rổ rồi thả."
            : "Bóng chạm vành hoặc vào nhầm rổ. Hãy thử cú ném khác.",
      );
    });

    gameControls.append(
      createSceneItem(
        "game-control-hint",
        "Kéo bóng vào rổ, hoặc dùng ← → để ngắm và Space để ném.",
      ),
    );
    scene.dataset.keyboardAim = "0";
  } else if (selectedMode === "wood-stack") {
    const field = document.createElement("div");
    field.className = "stack-field";
    const stack = document.createElement("div");
    stack.className = "stack-tower";
    tower.blocks.forEach((block, index) => {
      const placed = createSceneItem("wood-block placed-block", block.name);
      placed.style.width = `${block.width}%`;
      placed.style.left = `${block.left}%`;
      placed.style.bottom = `${index * 24}px`;
      stack.append(placed);
    });
    movingBlockLeft = 0;
    const movingBlock = createSceneItem(
      "wood-block moving-block",
      questions[currentQuestionIndex].correctPlace.name,
    );
    movingBlock.style.width = `${tower.width}%`;
    movingBlock.style.left = `${movingBlockLeft}%`;
    field.append(stack, movingBlock);
    scene.append(field);

    const moveBlock = (amount) => {
      const limit = 100 - tower.width;
      movingBlockLeft = Math.max(0, Math.min(limit, movingBlockLeft + amount));
      movingBlock.style.left = `${movingBlockLeft}%`;
    };
    const dropBlock = () => {
      const overlapStart = Math.max(tower.left, movingBlockLeft);
      const overlapEnd = Math.min(tower.left + tower.width, movingBlockLeft + tower.width);
      const overlapWidth = Math.max(0, overlapEnd - overlapStart);
      const overlapRatio = overlapWidth / tower.width;
      if (overlapRatio < 0.2) {
        field.classList.add("is-wobbling");
        activeImmersiveScene?.act({ type: "stack", success: false });
        finishAttempt(false, "Khối gỗ rơi khỏi tháp — thử canh khối tiếp theo.");
        return;
      }
      tower = {
        left: overlapStart,
        width: overlapWidth,
        blocks: [...tower.blocks, { left: overlapStart, width: overlapWidth, name: movingBlock.textContent }],
      };
      activeImmersiveScene?.act({ type: "stack", success: true });
      finishAttempt(
        true,
        `Xếp vững! ${Math.round(overlapRatio * 100)}% khối gỗ nằm trên tháp.`,
        overlapRatio,
      );
    };

    gameControls.append(
      makeButton("Thả khối · Space", "game-button", dropBlock),
      createSceneItem("game-control-hint", "Dùng phím ← → để canh vị trí."),
    );
    mechanicIntervalId = window.setInterval(() => {
      const limit = 100 - tower.width;
      movingBlockLeft += movingBlockDirection * 1.7;
      if (movingBlockLeft >= limit || movingBlockLeft <= 0) {
        movingBlockDirection *= -1;
      }
      movingBlockLeft = Math.max(0, Math.min(limit, movingBlockLeft));
      movingBlock.style.left = `${movingBlockLeft}%`;
    }, 40);
  } else if (selectedMode === "world") {
    gameControls.append(
      createSceneItem(
        "game-control-hint",
        "Dùng W A S D hoặc các mũi tên để di chuyển nhân vật; kéo chuột để thay đổi góc nhìn.",
      ),
    );
  } else {
    const course = document.createElement("div");
    course.className = "obstacle-course";
    const location = nextRunnerLocation();
    const backdrop = document.createElement("img");
    backdrop.className = "course-landmark-background";
    backdrop.alt = "";
    backdrop.setAttribute("aria-hidden", "true");
    const sign = document.createElement("p");
    sign.className = "course-sign";
    sign.setAttribute("aria-live", "polite");
    sign.hidden = true;
    const runner = document.createElement("img");
    runner.className = "course-runner";
    runner.src = "/html/minigame-runner.svg";
    runner.alt = "Nhân vật đang chạy";
    runner.draggable = false;
    applyRunnerSkin(runner);
    applyRunnerCharacter(runner);
    course.append(backdrop, runner, sign);
    setRunnerLandmarkBackdrop(course, location);
    scene.append(course);
    gameControls.append(
      makeButton("Nhảy · Space / ↑", "game-button", () => jumpRunner(runner)),
      makeButton(
        "Cúi né · ↓",
        "game-button secondary-game-button",
        () => duckRunner(runner),
      ),
      createSceneItem("game-control-hint", "Chạm đường chạy hoặc nhấn Space để nhảy; dùng ↓ để cúi."),
    );
    course.addEventListener("pointerdown", (event) => {
      if (event.target.closest(".course-obstacle")) return;
      jumpRunner(runner);
    });
  }

  gameScene.replaceChildren(scene);
  if (selectedMode === "obstacle") {
    startObstacleRun(
      gameScene.querySelector(".obstacle-course"),
      gameScene.querySelector(".course-runner"),
    );
  } else if (threeMount) {
    void loadImmersiveScene(scene, threeMount);
  }
}

function finishAttempt(isSuccess, message, precision = 1) {
  if (answered) return;
  answered = true;
  stopTimer();
  stopMechanics();

  if (isSuccess) {
    correctStreak += 1;
    const basePoints = POINTS_PER_ANSWER + remainingSeconds * SPEED_BONUS_PER_SECOND;
    const precisionPoints = Math.round(basePoints * Math.max(0.2, Math.min(1, precision)));
    const streakBonus = selectedMode === "table-tennis" ? correctStreak * 10 : 0;
    score = Math.min(2_000_000_000, score + precisionPoints + streakBonus);
    answerFeedback.classList.remove("is-incorrect");
    answerFeedback.textContent = `+${precisionPoints + streakBonus} điểm. ${message}`;
  } else {
    correctStreak = 0;
    answerFeedback.classList.add("is-incorrect");
    answerFeedback.textContent = message;
  }

  progressTrack.setAttribute("aria-valuenow", String(currentQuestionIndex + 1));
  progressBar.style.width = `${((currentQuestionIndex + 1) / questions.length) * 100}%`;
  updateScore();
  gameScene.querySelector(".scene-visual")?.classList.add(
    isSuccess ? "is-success" : "is-miss",
  );
  gameControls.querySelectorAll("button, input").forEach((control) => {
    control.disabled = true;
  });
  gameScene.querySelectorAll("button").forEach((control) => {
    control.disabled = true;
  });
  roundAdvanceTimeoutId = window.setTimeout(() => {
    if (isSuccess) {
      advanceQuestion();
    } else {
      finishGame(message);
    }
  }, isSuccess ? 650 : 900);
}

function jumpRunner(runner) {
  if (answered || runner.classList.contains("runner-jumping")) return;
  runner.classList.remove("runner-ducking");
  window.clearTimeout(runnerDuckTimeoutId);
  runner.classList.add("runner-jumping");
  window.setTimeout(() => runner.classList.remove("runner-jumping"), 650);
}

function duckRunner(runner) {
  if (answered || runner.classList.contains("runner-jumping")) return;
  runner.classList.add("runner-ducking");
  window.clearTimeout(runnerDuckTimeoutId);
  runnerDuckTimeoutId = window.setTimeout(() => {
    runner.classList.remove("runner-ducking");
    runnerDuckTimeoutId = undefined;
  }, 520);
}

function startObstacleRun(course, runner) {
  runnerDistance = 0;
  let previousFrameTime = 0;
  let nextObstacleDistance = Math.max(360, course.clientWidth * 0.9);
  let speed = 260;

  function spawnObstacle() {
    const type =
      runnerDistance > 700 && runnerRandom() < 0.24
        ? "obstacle-overhead"
        : "obstacle-ground";
    const element = createSceneItem("course-obstacle", "");
    element.classList.add(type);
    element.setAttribute("aria-hidden", "true");
    element.style.left = `${course.clientWidth + 24}px`;
    course.append(element);
    runnerObstacles.push({ element, x: course.clientWidth + 24, type, cleared: false });
  }

  function runFrame(timestamp) {
    if (answered) return;
    if (!previousFrameTime) previousFrameTime = timestamp;
    const elapsedSeconds = Math.min((timestamp - previousFrameTime) / 1000, 0.05);
    previousFrameTime = timestamp;
    speed = Math.min(520, 260 + runnerDistance * 0.025);
    runnerDistance += speed * elapsedSeconds;
    score = Math.min(2_000_000_000, Math.floor(runnerDistance / 8));
    updateScore();

    if (runnerDistance >= nextObstacleDistance) {
      spawnObstacle();
      nextObstacleDistance =
        runnerDistance + 470 + runnerRandom() * 210 - Math.min(90, (speed - 260) * 0.3);
    }

    const runnerBounds = runner.getBoundingClientRect();
    const remainingObstacles = [];
    for (const obstacle of runnerObstacles) {
      obstacle.x -= speed * elapsedSeconds;
      obstacle.element.style.left = `${obstacle.x}px`;
      const bounds = obstacle.element.getBoundingClientRect();
      const horizontalOverlap =
        runnerBounds.right - 10 > bounds.left + 5 &&
        runnerBounds.left + 10 < bounds.right - 5;
      const avoided =
        (obstacle.type === "obstacle-ground" &&
          runner.classList.contains("runner-jumping")) ||
        (obstacle.type === "obstacle-overhead" &&
          runner.classList.contains("runner-ducking"));

      if (horizontalOverlap && !avoided) {
        finishGame("Bạn va phải chướng ngại vật!");
        return;
      }

      if (!obstacle.cleared && obstacle.x + bounds.width < runnerBounds.left - 10) {
        obstacle.cleared = true;
        updateRunnerMilestone(course, course.querySelector(".course-sign"));
      }

      if (obstacle.x + bounds.width >= 0) {
        remainingObstacles.push(obstacle);
      } else {
        obstacle.element.remove();
      }
    }
    runnerObstacles = remainingObstacles;
    runnerFrameId = window.requestAnimationFrame(runFrame);
  }

  runner.classList.add("runner-running");
  runnerFrameId = window.requestAnimationFrame(runFrame);
}

function renderQuestion() {
  answered = false;
  const question = questions[currentQuestionIndex];
  roundNumber += 1;
  currentRoundRandom = activeMatch
    ? createSeededRandom((Number(activeMatch.seed) + roundNumber * 0x9e3779b9) >>> 0)
    : Math.random;
  const modeName = GAME_MODES[selectedMode].name;
  const isObstacleRun = selectedMode === "obstacle";

  modeLabel.textContent = modeName;
  sceneTitle.textContent = modeName;
  questionCount.textContent = isObstacleRun
    ? `Vượt qua 0/${OBSTACLES_PER_LANDMARK} chướng ngại vật để khám phá địa danh`
    : `Lượt ${roundNumber} · Danh mục ${currentQuestionIndex + 1}/${questions.length}`;
  const prompts = {
    football: `Tác phẩm “${question.work}” gắn với một trong các vùng sút. Chỉnh hướng và sút khi kim vào vùng xanh.`,
    "table-tennis": `Đỡ bóng nếu địa danh trên bóng thuộc tác phẩm “${question.work}”; để bóng lạc đề trôi qua.`,
    basketball: `Kéo bóng vào rổ ghi một địa danh thuộc tác phẩm “${question.work}”.`,
    "wood-stack": `Canh và thả khối gỗ mang tên “${question.correctPlace.name}” để dựng tháp địa danh.`,
    obstacle: "Chạy càng xa càng tốt! Nhảy qua bụi tre, cúi né chim bay và cố lập điểm cao.",
  };
  questionText.textContent = prompts[selectedMode];
  progressTrack.hidden = isObstacleRun;
  timerDisplay.closest(".timer-row").hidden = isObstacleRun;
  progressTrack.setAttribute("aria-valuemax", String(questions.length));
  progressTrack.setAttribute("aria-valuenow", String(currentQuestionIndex));
  progressBar.style.width = `${(currentQuestionIndex / questions.length) * 100}%`;
  answerFeedback.textContent = "";
  answerFeedback.classList.remove("is-incorrect");
  renderScene();
  updateScore();
  if (!isObstacleRun) startTimer();
}

async function loadLeaderboard() {
  if (!supabase) {
    leaderboardStatus.textContent = "Bảng xếp hạng chưa khả dụng vì thiếu cấu hình kết nối.";
    syncWorldLeaderboard([]);
    return;
  }

  leaderboardStatus.textContent = "Đang tải thành tích…";
  leaderboardList.replaceChildren();
  let response;
  try {
    response = await supabase.rpc("get_minigame_leaderboard", {
      p_game_id: leaderboardMode.value === "world" ? "obstacle" : leaderboardMode.value,
    });
  } catch (error) {
    leaderboardStatus.textContent = "Không tải được bảng xếp hạng. Vui lòng thử lại sau.";
    console.error("Could not load minigame leaderboard:", error);
    return;
  }
  const { data, error } = response;
  if (error) {
    leaderboardStatus.textContent = "Không tải được bảng xếp hạng. Vui lòng thử lại sau.";
    console.error("Could not load minigame leaderboard:", error.message);
    return;
  }

  const entries = Array.isArray(data) ? data : [];
  leaderboardStatus.textContent = entries.length
    ? `Top ${entries.length} thành tích cao nhất`
    : "Chưa có thành tích. Hãy là người đầu tiên ghi danh!";
  entries.forEach((entry, index) => {
    const item = document.createElement("li");
    item.className = "leaderboard-row";
    const rank = document.createElement("span");
    rank.className = "leaderboard-rank";
    rank.textContent = String(index + 1);
    const name = document.createElement("span");
    name.className = "leaderboard-name";
    name.textContent = entry.display_name || "Thành viên";
    const points = document.createElement("strong");
    points.className = "leaderboard-score";
    points.textContent = `${entry.score} điểm`;
    item.append(rank, name, points);
    leaderboardList.append(item);
  });
  syncWorldLeaderboard(entries);
}

function syncWorldLeaderboard(entries) {
  if (!worldLeaderboardList) return;
  worldLeaderboardList.replaceChildren();
  const visibleEntries = entries.slice(0, 8);
  if (worldLeaderboardStatus) {
    worldLeaderboardStatus.textContent = visibleEntries.length
      ? `${visibleEntries.length} nhà khám phá`
      : "Chưa có dữ liệu";
  }
  if (!visibleEntries.length) {
    const empty = document.createElement("li");
    empty.className = "world-leaderboard-row";
    empty.textContent = "Hãy là người đầu tiên khám phá!";
    worldLeaderboardList.append(empty);
    return;
  }
  visibleEntries.forEach((entry, index) => {
    const item = document.createElement("li");
    item.className = "world-leaderboard-row";
    const rank = document.createElement("span");
    rank.textContent = String(index + 1);
    const name = document.createElement("span");
    name.textContent = entry.display_name || "Thành viên";
    const score = document.createElement("strong");
    score.textContent = `${entry.score} điểm`;
    item.append(rank, name, score);
    worldLeaderboardList.append(item);
  });
}

async function saveScore() {
  if (!currentUser) {
    submissionStatus.textContent = "Bạn có thể chơi tiếp; hãy đăng nhập để ghi danh điểm.";
    return;
  }
  if (!supabase) {
    submissionStatus.textContent = "Không thể kết nối để lưu điểm. Vui lòng thử lại sau.";
    return;
  }

  submissionStatus.textContent = "Đang lưu thành tích…";
  let response;
  try {
    response = await supabase.rpc("submit_minigame_score", {
      p_game_id: selectedMode,
      p_score: score,
    });
  } catch (error) {
    submissionStatus.textContent = "Chưa lưu được thành tích. Vui lòng thử lại sau.";
    console.error("Could not submit minigame score:", error);
    return;
  }
  const { error } = response;
  if (error) {
    submissionStatus.textContent = "Chưa lưu được thành tích. Vui lòng thử lại sau.";
    console.error("Could not submit minigame score:", error.message);
    return;
  }
  submissionStatus.textContent = "Thành tích tốt nhất đã được ghi danh!";
  if (leaderboardMode.value === selectedMode) await loadLeaderboard();
}

async function awardStudioPoints() {
  pointsRewardStatus.textContent = "";
  if (!currentUser || !supabase) {
    pointsRewardStatus.textContent =
      "Đăng nhập bằng email đã xác minh để nhận điểm đổi skin.";
    return;
  }

  try {
    const sessionId = await studioSessionPromise;
    if (!sessionId) {
      pointsRewardStatus.textContent =
        "Không thể xác nhận phiên chơi để nhận điểm. Hãy thử bắt đầu lượt mới.";
      return;
    }
    const { data, error } = await supabase.rpc("claim_minigame_reward", {
      p_session_id: sessionId,
    });
    if (error) throw error;

    const reward = Array.isArray(data) ? data[0] : data;
    if (reward?.points_awarded > 0) {
      pointsRewardStatus.textContent =
        `+${reward.points_awarded} điểm sáng tạo · Ví hiện có ${reward.wallet_balance} điểm.`;
      document.dispatchEvent(new Event("studio:refresh"));
    } else {
      pointsRewardStatus.textContent =
        "Chế độ này đã nhận thưởng hôm nay hoặc bạn đã dùng hết 3 lượt thưởng trong ngày.";
    }
  } catch (error) {
    pointsRewardStatus.textContent = error.message?.includes("minigame_session_invalid")
      ? "Lượt cần kéo dài ít nhất 20 giây để nhận điểm."
      : "Chưa nhận được điểm thưởng. Hãy xác minh email hoặc thử lại sau.";
    console.error("Could not claim studio points:", error);
  }
}

function applyRunnerSkin(runner) {
  if (equippedSkinId && RUNNER_SKIN_IDS.has(equippedSkinId)) {
    runner.dataset.skin = equippedSkinId;
  } else {
    delete runner.dataset.skin;
  }
}

function applyRunnerCharacter(runner) {
  if (RUNNER_CHARACTER_IDS.has(equippedCharacterId)) {
    runner.dataset.character = equippedCharacterId;
  } else {
    delete runner.dataset.character;
  }
}

async function refreshRunnerSkin(user = currentUser) {
  equippedSkinId = null;
  equippedCharacterId = null;
  if (user && supabase) {
    let fields = ["equipped_skin_id", "equipped_character_id"];
    while (fields.length) {
      const { data, error } = await supabase
        .from("profiles")
        .select(fields.join(", "))
        .eq("id", user.id)
        .maybeSingle();
      if (!error) {
        equippedSkinId = RUNNER_SKIN_IDS.has(data?.equipped_skin_id)
          ? data.equipped_skin_id
          : null;
        equippedCharacterId = RUNNER_CHARACTER_IDS.has(data?.equipped_character_id)
          ? data.equipped_character_id
          : null;
        break;
      }
      const missingField = fields.find((field) =>
        error.code === "42703" &&
        new RegExp(field, "i").test(`${error.message || ""} ${error.details || ""}`),
      );
      if (missingField) {
        fields = fields.filter((field) => field !== missingField);
        continue;
      }
      console.error("Could not load equipped player appearance:", error);
      break;
    }
  }
  const runner = gameScene.querySelector(".course-runner");
  if (runner) {
    applyRunnerSkin(runner);
    applyRunnerCharacter(runner);
  }
}

function finishGame(reason) {
  if (gameHasEnded) return;
  gameHasEnded = true;
  stopTimer();
  stopMechanics();
  window.clearInterval(progressBroadcastIntervalId);
  progressBroadcastIntervalId = undefined;
  disposeImmersiveScene();
  playPanel.hidden = true;
  resultPanel.hidden = false;
  resultTitle.textContent = "Lượt chơi kết thúc";
  finalScore.textContent = `${score} điểm`;
  resultMessage.textContent =
    selectedMode === "obstacle"
      ? `Bạn đã chạy được ${score} điểm. ${reason}`
      : `Bạn đã vượt qua ${Math.max(0, roundNumber - 1)} lượt. ${reason}`;
  submissionStatus.textContent = "";
  pointsRewardStatus.textContent = "";
  if (activeMatch) {
    matchResultStatus.hidden = false;
    matchResultStatus.textContent = "Bạn đã kết thúc lượt; đang chờ đối thủ hoàn thành.";
    restartButton.disabled = true;
    restartButton.textContent = "Đang chờ đối thủ";
    if (onlineClient) {
      void onlineClient.submitResult(score).catch((error) => {
        matchResultStatus.textContent = "Chưa gửi được kết quả trận đấu. Vui lòng kiểm tra kết nối.";
        console.error("Could not submit minigame match result:", error);
      });
    } else {
      matchResultStatus.textContent = "Mất kết nối tài khoản; kết quả trận chưa được gửi.";
    }
    submissionStatus.textContent = "Điểm trận chỉ dùng để so sánh và không ghi vào bảng xếp hạng.";
  } else {
    matchResultStatus.hidden = true;
    restartButton.disabled = false;
    restartButton.textContent = "Chơi lại";
    if (selectedMode !== "world") void saveScore();
    if (selectedMode !== "world") void awardStudioPoints();
  }
}

function startGame(mode = selectedMode, match = null) {
  if (!GAME_MODES[mode]) return;
  stopTimer();
  stopMechanics();
  window.clearInterval(progressBroadcastIntervalId);
  progressBroadcastIntervalId = undefined;
  pointsRewardStatus.textContent = "";
  if (!match && onlineClient) {
    void onlineClient.cancelQueue().catch((error) => {
      console.error("Could not leave minigame matchmaking queue:", error);
      matchmakingStatus.textContent = "Không thể hủy tìm trận. Vui lòng thử lại.";
    });
  }
  if (workQuestions.length === 0 || placeNames.length < 4) {
    if (authStatus) authStatus.textContent = "Chưa đủ dữ liệu địa danh để bắt đầu thế giới.";
    return;
  }

  selectedMode = mode;
  gameHasEnded = false;
  activeMatch = match;
  studioSessionPromise = mode !== "world" && !activeMatch && currentUser && supabase
    ? supabase
        .rpc("start_minigame_session", { p_game_id: selectedMode })
        .then(({ data, error }) => {
          if (error) throw error;
          return data;
        })
        .catch((error) => {
          console.error("Could not start studio points session:", error);
          return null;
        })
    : null;
  matchRandom = null;
  runnerRandom = Math.random;
  if (activeMatch) {
    matchRandom = createSeededRandom(activeMatch.seed);
    runnerRandom = createSeededRandom(Number(activeMatch.seed) ^ 0x5f356495);
    questions = createQuestionDeck(activeMatch.seed);
  } else {
    questions = shuffle(workQuestions).map((workEntry) => createQuestion(workEntry));
  }
  currentQuestionIndex = 0;
  roundNumber = 0;
  score = 0;
  correctStreak = 0;
  runnerLandmarkBag = shuffle(runnerLocations, matchRandom || Math.random);
  runnerLandmarkIndex = 0;
  runnerLastLocation = null;
  runnerClearedObstacles = 0;
  tower = { left: 18, width: 64, blocks: [] };
  movingBlockDirection = 1;
  if (modeList) modeList.hidden = true;
  characterSection?.setAttribute("hidden", "");
  worldLaunch?.setAttribute("hidden", "");
  resultPanel.hidden = true;
  playPanel.hidden = false;
  restartButton.disabled = false;
  restartButton.textContent = "Chơi lại";
  opponentStatus.hidden = !activeMatch;
  matchResultStatus.hidden = true;
  if (activeMatch) {
    progressBroadcastIntervalId = window.setInterval(() => {
      void onlineClient?.sendProgress({
        score,
        round: roundNumber,
        finished: false,
      });
    }, 2500);
  }
  renderQuestion();
}

function advanceQuestion() {
  currentQuestionIndex += 1;
  if (currentQuestionIndex >= questions.length) {
    if (activeMatch) {
      currentQuestionIndex = 0;
    } else {
      questions = shuffle(workQuestions).map((workEntry) => createQuestion(workEntry));
      currentQuestionIndex = 0;
    }
  }
  renderQuestion();
}

function updateAuthStatus() {
  if (authStatus) {
    authStatus.textContent = currentUser
      ? "Đã đăng nhập · nhân vật và tiến trình khám phá được đồng bộ."
      : "Có thể khám phá ngay; đăng nhập để đồng bộ nhân vật của bạn.";
  }
  if (leaderboardSignin) leaderboardSignin.hidden = Boolean(currentUser);
  if (onlineLobby) onlineLobby.hidden = !currentUser || !supabase;
}

function renderOnlinePlayers(players) {
  onlineCount.textContent = `${players.length} người`;
  onlinePlayerList.replaceChildren();

  if (players.length === 0) {
    const emptyItem = document.createElement("li");
    emptyItem.textContent = "Chưa có người chơi online.";
    onlinePlayerList.append(emptyItem);
    return;
  }

  players.slice(0, 20).forEach((player) => {
    const item = document.createElement("li");
    item.textContent =
      player.user_id === currentUser?.id
        ? `${player.display_name || "Thành viên"} (bạn)`
        : player.display_name || "Thành viên";
    onlinePlayerList.append(item);
  });

  if (players.length > 20) {
    const moreItem = document.createElement("li");
    moreItem.textContent = `+ ${players.length - 20} người nữa`;
    onlinePlayerList.append(moreItem);
  }
}

function updateMatchmakingControls(status) {
  const isWaiting = status === "waiting";
  const isActive = status === "active";
  joinMatchButton.disabled = isWaiting || isActive;
  cancelMatchButton.hidden = !isWaiting;
  matchMode.disabled = isWaiting || isActive;
  modeList?.querySelectorAll("button").forEach((button) => {
    button.disabled = isWaiting || isActive;
  });

  if (isWaiting) {
    matchmakingStatus.textContent = "Đang tìm người chơi cùng chế độ…";
  } else if (status === "cancelled") {
    matchmakingStatus.textContent = "Đã hủy tìm trận.";
  } else if (!isActive) {
    matchmakingStatus.textContent = "Chọn trò chơi để tìm đối thủ.";
  }
}

function startMatchedGame(match) {
  matchmakingStatus.textContent =
    `Đã ghép với ${match.opponent_name || "người chơi"} · bắt đầu trận đấu…`;
  opponentStatus.textContent =
    `Đang đấu với ${match.opponent_name || "đối thủ"} · cùng bộ câu hỏi và thử thách.`;
  updateMatchmakingControls("active");
  matchMode.value = match.game_id;
  startGame(match.game_id, match);
}

function handleMatchUpdate(match) {
  if (!activeMatch || activeMatch.match_id !== match.match_id) return;

  const opponentIsPlayerOne = match.player_one_id === activeMatch.opponent_id;
  const opponentFinished = opponentIsPlayerOne
    ? match.player_one_finished
    : match.player_two_finished;
  const opponentOnline = opponentIsPlayerOne
    ? match.player_one_online
    : match.player_two_online;
  const opponentName = activeMatch.opponent_name || "Đối thủ";
  opponentStatus.hidden = false;
  opponentStatus.textContent = opponentFinished
    ? `${opponentName} đã hoàn thành lượt.`
    : opponentOnline
      ? `Đang chờ ${opponentName} · trận đấu đang diễn ra.`
      : `${opponentName} đang ngoại tuyến; trận sẽ đồng bộ khi họ kết nối lại.`;

  if (!resultPanel.hidden && !matchResultStatus.hidden) {
    matchResultStatus.textContent = opponentFinished
      ? "Cả hai đã hoàn thành; đang xác nhận kết quả."
      : opponentOnline
        ? "Bạn đã xong lượt; đang chờ đối thủ hoàn thành."
        : "Đối thủ đang ngoại tuyến; kết quả sẽ được cập nhật khi họ quay lại.";
  }
}

function handleOpponentProgress(progress) {
  if (!activeMatch) return;
  const opponentName = activeMatch.opponent_name || "Đối thủ";
  opponentStatus.hidden = false;
  opponentStatus.textContent = progress.finished
    ? `${opponentName} đã hoàn thành lượt với ${progress.score} điểm.`
    : `${opponentName} · lượt ${progress.round} · ${progress.score} điểm`;

  if (!resultPanel.hidden && !matchResultStatus.hidden) {
    matchResultStatus.textContent = progress.finished
      ? `${opponentName} đã kết thúc lượt; đang xác nhận kết quả.`
      : `Bạn đã xong lượt; ${opponentName} vẫn đang chơi.`;
  }
}

function handleMatchFinished(match) {
  updateMatchmakingControls(match.status);
  if (!activeMatch || activeMatch.match_id !== match.match_id) {
    matchmakingStatus.textContent =
      match.status === "completed" ? "Trận đấu đã kết thúc." : "Trận đấu đã hết hạn.";
    return;
  }

  activeMatch.completed = match.status === "completed";
  matchResultStatus.hidden = false;
  restartButton.disabled = false;
  restartButton.textContent = "Chơi đơn lại";

  if (match.status !== "completed") {
    activeMatch.completed = true;
    restartButton.disabled = false;
    restartButton.textContent = "Chơi đơn lại";
    matchResultStatus.textContent = "Trận đấu đã hết hạn hoặc bị hủy.";
    resultTitle.textContent = "Trận đấu đã kết thúc";
    if (resultPanel.hidden) matchmakingStatus.textContent = "Trận đấu đã hết hạn hoặc bị hủy.";
    if (!gameHasEnded) {
      gameHasEnded = true;
      stopTimer();
      stopMechanics();
      window.clearInterval(progressBroadcastIntervalId);
      progressBroadcastIntervalId = undefined;
      disposeImmersiveScene();
      playPanel.hidden = true;
      resultPanel.hidden = false;
      finalScore.textContent = `${score} điểm`;
      resultMessage.textContent = "Lượt chơi đã dừng vì trận đấu không còn hoạt động.";
    }
    return;
  }

  const ownScore =
    match.player_one_id === currentUser?.id
      ? match.player_one_score
      : match.player_two_score;
  const opponentScore =
    match.player_one_id === currentUser?.id
      ? match.player_two_score
      : match.player_one_score;
  resultTitle.textContent =
    match.winner_id === currentUser?.id
      ? "Bạn thắng!"
      : match.winner_id
        ? "Đối thủ thắng"
        : "Trận hòa";
  finalScore.textContent = `${ownScore} điểm · Đối thủ ${opponentScore} điểm`;
  resultMessage.textContent = "Hai người đã hoàn thành cùng một bộ câu hỏi.";
  matchResultStatus.textContent = "Kết quả trận đấu đã được xác nhận.";
  if (resultPanel.hidden) matchmakingStatus.textContent = `Trận đấu đã kết thúc · ${resultTitle.textContent}`;
}

function syncOnlineClient(user) {
  if (!supabase || !user) {
    onlineClient?.stop();
    onlineClient = null;
    updateMatchmakingControls("idle");
    return;
  }
  if (onlineClient?.userId === user.id) return;

  onlineClient?.stop();
  onlineClient = new MinigameOnline(supabase, user.id, {
    onOnlinePlayers: renderOnlinePlayers,
    onQueueStatus: ({ status }) => updateMatchmakingControls(status),
    onMatchFound: startMatchedGame,
    onMatchUpdate: handleMatchUpdate,
    onOpponentProgress: handleOpponentProgress,
    onMatchFinished: handleMatchFinished,
    onMatchConnection: (status) => {
      if (status === "SUBSCRIBED" && activeMatch) {
        opponentStatus.textContent =
          `Đã kết nối trực tiếp với ${activeMatch.opponent_name || "đối thủ"}.`;
      }
    },
    onError: (message) => {
      matchmakingStatus.textContent = message;
      if (activeMatch && !playPanel.hidden) opponentStatus.textContent = message;
      if (activeMatch && !resultPanel.hidden) matchResultStatus.textContent = message;
    },
  });
  onlineClient.start();
}

modeList?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-mode]");
  if (button) startGame(button.dataset.mode);
});

joinMatchButton?.addEventListener("click", async () => {
  if (!currentUser || !onlineClient) {
    matchmakingStatus.textContent = "Đăng nhập để tham gia ghép trận.";
    return;
  }

  joinMatchButton.disabled = true;
  matchMode.disabled = true;
  cancelMatchButton.hidden = true;
  modeList?.querySelectorAll("button").forEach((button) => {
    button.disabled = true;
  });
  matchmakingStatus.textContent = "Đang tham gia hàng chờ…";
  try {
    await onlineClient.joinQueue(matchMode.value);
  } catch (error) {
    updateMatchmakingControls("idle");
    matchmakingStatus.textContent = "Không thể tìm trận. Vui lòng thử lại sau.";
    console.error("Could not join minigame matchmaking queue:", error);
  }
});

cancelMatchButton?.addEventListener("click", async () => {
  if (!onlineClient) return;
  cancelMatchButton.disabled = true;
  try {
    await onlineClient.cancelQueue();
  } catch (error) {
    matchmakingStatus.textContent = "Không thể hủy tìm trận. Vui lòng thử lại.";
    console.error("Could not cancel minigame matchmaking:", error);
  } finally {
    cancelMatchButton.disabled = false;
  }
});

backToModesButton.addEventListener("click", () => {
  if (activeMatch && !gameHasEnded) {
    finishGame("Bạn đã rời trận.");
    return;
  }
  stopTimer();
  stopMechanics();
  window.clearInterval(progressBroadcastIntervalId);
  progressBroadcastIntervalId = undefined;
  disposeImmersiveScene();
  playPanel.hidden = true;
  if (modeList) modeList.hidden = false;
  document.querySelector(".character-section")?.removeAttribute("hidden");
  document.querySelector(".world-launch")?.removeAttribute("hidden");
});

restartButton.addEventListener("click", () => {
  if (activeMatch && !activeMatch.completed) return;
  startGame(selectedMode);
});

backToModesFromResultButton.addEventListener("click", () => {
  resultPanel.hidden = true;
  if (modeList) modeList.hidden = false;
  opponentStatus.hidden = true;
  if (activeMatch?.completed) activeMatch = null;
});

leaderboardMode.addEventListener("change", () => void loadLeaderboard());

document.addEventListener("keydown", (event) => {
  if (
    playPanel.hidden ||
    !document.getElementById("creator-play-panel").hidden ||
    answered ||
    event.target instanceof HTMLInputElement
  ) return;

  if (selectedMode === "football" && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
    const aim = gameControls.querySelector('input[type="range"]');
    const max = Number(aim.max);
    aim.value = String(
      Math.max(0, Math.min(max, Number(aim.value) + (event.key === "ArrowRight" ? 1 : -1))),
    );
    aim.dispatchEvent(new Event("input"));
  } else if (selectedMode === "table-tennis" && event.key === " ") {
    event.preventDefault();
    gameControls.querySelector("button")?.click();
  } else if (selectedMode === "table-tennis" && event.key === "Enter") {
    event.preventDefault();
    gameControls.querySelectorAll("button")[1]?.click();
  } else if (selectedMode === "basketball" && ["ArrowLeft", "ArrowRight"].includes(event.key)) {
    event.preventDefault();
    const scene = gameScene.querySelector(".scene-visual");
    const targets = [...scene.querySelectorAll(".basket-target")];
    let index = Number(scene.dataset.keyboardAim || 0);
    index = (index + (event.key === "ArrowRight" ? 1 : -1) + targets.length) % targets.length;
    scene.dataset.keyboardAim = String(index);
    targets.forEach((target, targetIndex) => {
      target.classList.toggle("is-aimed", targetIndex === index);
    });
  } else if (selectedMode === "basketball" && event.key === " ") {
    event.preventDefault();
    const scene = gameScene.querySelector(".scene-visual");
    const index = Number(scene.dataset.keyboardAim || 0);
    scene.querySelectorAll(".basket-target")[index]?.click();
  } else if (selectedMode === "wood-stack") {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const block = gameScene.querySelector(".moving-block");
      movingBlockLeft = Math.max(
        0,
        Math.min(
          100 - tower.width,
          movingBlockLeft + (event.key === "ArrowRight" ? 4 : -4),
        ),
      );
      block.style.left = `${movingBlockLeft}%`;
    } else if (event.key === " ") {
      event.preventDefault();
      gameControls.querySelector("button")?.click();
    }
  } else if (selectedMode === "obstacle" && [" ", "ArrowUp"].includes(event.key)) {
    event.preventDefault();
    gameControls.querySelector("button")?.click();
  } else if (selectedMode === "obstacle" && event.key === "ArrowDown") {
    event.preventDefault();
    gameControls.querySelectorAll("button")[1]?.click();
  }
});

const worldCharacterList = document.getElementById("world-character-list");
const enterWorldButton = document.getElementById("enter-world-button");
const characterSection = document.querySelector(".character-section");
const worldLaunch = document.querySelector(".world-launch");

const worldCharacterIds = {
  reader: "character-reader",
  explorer: "character-explorer",
  poet: "character-poet",
};

const savedWorldCharacter = window.localStorage.getItem("literary-world-character");
if (worldCharacterIds[savedWorldCharacter]) {
  equippedCharacterId = worldCharacterIds[savedWorldCharacter];
  worldCharacterList?.querySelectorAll("[data-world-character]").forEach((button) => {
    button.classList.toggle(
      "is-selected",
      button.dataset.worldCharacter === savedWorldCharacter,
    );
  });
} else {
  equippedCharacterId = "character-reader";
}

worldCharacterList?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-world-character]");
  if (!button) return;
  const characterKey = button.dataset.worldCharacter;
  if (!worldCharacterIds[characterKey]) return;
  equippedCharacterId = worldCharacterIds[characterKey];
  window.localStorage.setItem("literary-world-character", characterKey);
  worldCharacterList.querySelectorAll("[data-world-character]").forEach((card) => {
    card.classList.toggle("is-selected", card === button);
  });
});

async function enterOpenWorld() {
  stopTimer();
  stopMechanics();
  disposeImmersiveScene();
  selectedMode = "world";
  gameHasEnded = false;
  worldScreen.hidden = false;
  document.body.classList.add("world-open");
  const gamePage = document.querySelector(".game-page");
  if (gamePage) gamePage.hidden = true;
  const header = document.getElementById("header");
  const footer = document.getElementById("footer");
  if (header) header.hidden = true;
  if (footer) footer.hidden = true;
  const scene = document.createElement("div");
  scene.className = "scene-visual scene-world";
  await loadImmersiveScene(scene, worldGameMount);
  void loadLeaderboard();
  if (worldScreen.requestFullscreen) {
    try {
      await worldScreen.requestFullscreen();
    } catch (error) {
      console.info("[World] Fullscreen permission is available only in user gesture.", error);
    }
  }
}

function exitOpenWorld() {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  disposeImmersiveScene();
  worldScreen.hidden = true;
  document.body.classList.remove("world-open");
  const gamePage = document.querySelector(".game-page");
  if (gamePage) gamePage.hidden = false;
  const header = document.getElementById("header");
  const footer = document.getElementById("footer");
  if (header) header.hidden = false;
  if (footer) footer.hidden = false;
  characterSection?.removeAttribute("hidden");
  worldLaunch?.removeAttribute("hidden");
}

enterWorldButton?.addEventListener("click", () => void enterOpenWorld());
exitWorldButton?.addEventListener("click", exitOpenWorld);

worldFullscreenButton?.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
    } else {
      await worldScreen.requestFullscreen();
    }
  } catch (error) {
    console.info("[World] Could not toggle fullscreen.", error);
  }
});

worldNotificationsButton?.addEventListener("click", () => {
  worldNotifications?.classList.toggle("is-open");
  if (worldNotificationBadge) worldNotificationBadge.hidden = true;
});

worldNotificationsClose?.addEventListener("click", () => {
  worldNotifications?.classList.remove("is-open");
});

document.querySelectorAll("[data-world-key]").forEach((button) => {
  const key = button.dataset.worldKey;
  const setKey = (active) => {
    if (!worldScreen || worldScreen.hidden) return;
    const eventKey = key;
    if (active) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: eventKey }));
    } else {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: eventKey }));
    }
  };
  button.addEventListener("pointerdown", () => setKey(true));
  button.addEventListener("pointerup", () => setKey(false));
  button.addEventListener("pointerleave", () => setKey(false));
});

window.addEventListener("literary-world-location", (event) => {
  const name = event.detail?.name;
  if (!name || !worldLocationName) return;
  worldLocationName.textContent = name;
  const landmark = runnerLocations.find((location) => location.name === name);
  if (worldLocationLink) {
    worldLocationLink.href = landmark?.pageUrl || "../index.html";
  }
  if (worldLocationAction) {
    worldLocationAction.textContent = landmark
      ? `Mở ${landmark.grade} · ${landmark.workName}`
      : "Khám phá bản đồ";
  }
  const notificationList = document.getElementById("world-notification-list");
  if (!notificationList) return;
  const alreadyShown = [...notificationList.querySelectorAll("strong")]
    .some((heading) => heading.textContent === `Đã đến ${name}`);
  if (alreadyShown) return;
  const article = document.createElement("article");
  article.innerHTML = `
    <span>📍</span>
    <div>
      <strong>Đã đến ${name}</strong>
      <p>Một địa danh mới trong hành trình khám phá văn học.</p>
    </div>
  `;
  notificationList.prepend(article);
  if (worldNotificationBadge) {
    worldNotificationBadge.hidden = false;
    worldNotificationBadge.textContent = String(
      Math.max(1, Number(worldNotificationBadge.textContent || 0) + 1),
    );
  }
});

supabase = getSupabaseClient();

if (supabase) {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) {
      if (authStatus) authStatus.textContent = "Không thể kiểm tra trạng thái đăng nhập.";
      console.error("Could not read the current session:", error.message);
    } else {
      currentUser = data.session?.user ?? null;
      updateAuthStatus();
      syncOnlineClient(currentUser);
      void refreshRunnerSkin(currentUser);
    }
  } catch (error) {
    if (authStatus) authStatus.textContent = "Không thể kiểm tra trạng thái đăng nhập.";
    console.error("Could not read the current session:", error);
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user ?? null;
    updateAuthStatus();
    const user = currentUser;
    window.setTimeout(() => {
      syncOnlineClient(user);
      void refreshRunnerSkin(user);
    }, 0);
  });
  window.addEventListener("pagehide", () => onlineClient?.stop(), { once: true });
  await loadLeaderboard();
} else {
  if (authStatus) authStatus.textContent = "Đăng nhập và bảng xếp hạng sẽ khả dụng khi kết nối được cấu hình.";
  await loadLeaderboard();
}

document.addEventListener("studio:skin-equipped", (event) => {
  const skinId = event.detail?.skinId;
  equippedSkinId = RUNNER_SKIN_IDS.has(skinId) ? skinId : null;
  const runner = gameScene.querySelector(".course-runner");
  if (runner) applyRunnerSkin(runner);
});

document.addEventListener("studio:character-equipped", (event) => {
  const characterId = event.detail?.characterId;
  equippedCharacterId = RUNNER_CHARACTER_IDS.has(characterId) ? characterId : null;
  const runner = gameScene.querySelector(".course-runner");
  if (runner) applyRunnerCharacter(runner);
});
