import { getSupabaseClient } from "./supabase-client.js";

const supabase = getSupabaseClient();
const skinIds = ["skin-sage", "skin-river", "skin-sunset", "skin-lotus", "skin-gold"];
const characterIds = [
  "character-reader",
  "character-explorer",
  "character-poet",
  "character-bamboo",
  "character-lotus",
  "character-starlight",
];
const characterGlyphs = {
  "character-reader": "📖",
  "character-explorer": "🧭",
  "character-poet": "✒️",
  "character-bamboo": "🎋",
  "character-lotus": "🪷",
  "character-starlight": "✨",
};
const pieceLabels = {
  bamboo: "Bụi tre",
  rock: "Tảng đá",
  bird: "Chim bay",
  tree: "Cây cổ thụ",
  lantern: "Đèn lồng",
};
const themeLabels = {
  field: "Đồng quê",
  mountain: "Núi rừng",
  river: "Sông nước",
  forest: "Rừng xanh",
  city: "Phố cổ",
};

const studioAuthStatus = document.getElementById("studio-auth-status");
const pointsDisplay = document.getElementById("studio-points");
const currencyDisplay = document.getElementById("studio-currency");
const exchangeForm = document.getElementById("studio-exchange-form");
const exchangePointsInput = document.getElementById("studio-exchange-points");
const exchangeButton = document.getElementById("studio-exchange-submit");
const exchangeStatus = document.getElementById("studio-exchange-status");
const shopStatus = document.getElementById("studio-shop-status");
const skinList = document.getElementById("studio-skin-list");
const characterList = document.getElementById("studio-character-list");
const gameForm = document.getElementById("creator-game-form");
const titleInput = document.getElementById("creator-game-title");
const descriptionInput = document.getElementById("creator-game-description");
const themeInput = document.getElementById("creator-game-theme");
const pieceSequence = document.getElementById("creator-piece-sequence");
const gamePreview = document.getElementById("creator-game-preview");
const editorStatus = document.getElementById("creator-editor-status");
const myGames = document.getElementById("creator-my-games");
const publicGames = document.getElementById("creator-public-games");
const publicStatus = document.getElementById("creator-public-status");
const saveDraftButton = document.getElementById("creator-save-draft");
const newGameButton = document.getElementById("creator-new-game");
const playPanel = document.getElementById("creator-play-panel");
const playTitle = document.getElementById("creator-play-title");
const playDescription = document.getElementById("creator-play-description");
const playProgress = document.getElementById("creator-play-progress");
const playScene = document.getElementById("creator-play-scene");
const jumpButton = document.getElementById("creator-jump");
const duckButton = document.getElementById("creator-duck");

let currentUser = null;
let currentSkin = null;
let ownedSkins = new Set();
let currentCharacter = null;
let ownedCharacters = new Set();
let activeGameId = null;
let items = [];
let playState = null;
let playTimer;

function showError(element, label, error) {
  element.textContent = `${label} Vui lòng thử lại sau.`;
  console.error(label, error);
}

function asRows(data) {
  if (Array.isArray(data)) return data;
  return data ? [data] : [];
}

function formatStoreCurrency(amount) {
  return Number(amount).toLocaleString("vi-VN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function renderPieces() {
  pieceSequence.replaceChildren();
  items.forEach((piece, index) => {
    const row = document.createElement("li");
    row.className = "creator-piece-row";
    row.draggable = true;
    row.dataset.index = String(index);

    const name = document.createElement("span");
    name.textContent = `${index + 1}. ${pieceLabels[piece]}`;
    row.append(name);

    const moveUp = document.createElement("button");
    moveUp.type = "button";
    moveUp.className = "text-button";
    moveUp.textContent = "Lên";
    moveUp.disabled = index === 0;
    moveUp.setAttribute("aria-label", `Di chuyển ${pieceLabels[piece]} lên`);
    moveUp.addEventListener("click", () => {
      [items[index - 1], items[index]] = [items[index], items[index - 1]];
      renderPieces();
    });

    const moveDown = document.createElement("button");
    moveDown.type = "button";
    moveDown.className = "text-button";
    moveDown.textContent = "Xuống";
    moveDown.disabled = index === items.length - 1;
    moveDown.setAttribute("aria-label", `Di chuyển ${pieceLabels[piece]} xuống`);
    moveDown.addEventListener("click", () => {
      [items[index], items[index + 1]] = [items[index + 1], items[index]];
      renderPieces();
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "text-button";
    remove.textContent = "Bỏ";
    remove.setAttribute("aria-label", `Bỏ ${pieceLabels[piece]}`);
    remove.addEventListener("click", () => {
      items.splice(index, 1);
      renderPieces();
    });
    row.append(moveUp, moveDown, remove);
    pieceSequence.append(row);
  });

  gamePreview.replaceChildren();
  if (items.length === 0) {
    gamePreview.textContent = "Thêm vật phẩm để xem trước đường chạy.";
    return;
  }
  const previewTitle = document.createElement("strong");
  previewTitle.textContent = themeLabels[themeInput.value] || "Đường chạy";
  gamePreview.append(previewTitle);
  const track = document.createElement("div");
  track.className = `creator-preview-track theme-${themeInput.value}`;
  items.forEach((piece) => {
    const obstacle = document.createElement("span");
    obstacle.className = `creator-obstacle obstacle-${piece}`;
    obstacle.textContent = pieceLabels[piece];
    track.append(obstacle);
  });
  gamePreview.append(track);
}

function resetEditor() {
  activeGameId = null;
  items = [];
  gameForm.reset();
  renderPieces();
  editorStatus.textContent = "";
  newGameButton.hidden = true;
  saveDraftButton.disabled = false;
  gameForm.querySelector('[type="submit"]').disabled = false;
}

async function loadStudioState() {
  if (!supabase || !currentUser) {
    pointsDisplay.textContent = "—";
    currencyDisplay.textContent = "—";
    exchangeButton.disabled = true;
    skinList.replaceChildren();
    characterList.replaceChildren();
    currentCharacter = null;
    ownedCharacters.clear();
    studioAuthStatus.textContent = supabase
      ? "Đăng nhập bằng email đã xác minh để dùng cửa hàng và xưởng."
      : "Cửa hàng đang tạm ngưng vì chưa kết nối dịch vụ tài khoản.";
    return;
  }

  exchangeButton.disabled = true;
  studioAuthStatus.textContent = "Đang tải ví và bộ sưu tập…";
  try {
    const [
      { data: stateData, error: stateError },
      { data: catalog, error: catalogError },
      { data: characterStateData, error: characterStateError },
      { data: characterCatalog, error: characterCatalogError },
    ] = await Promise.all([
      supabase.rpc("get_studio_state"),
      supabase
        .from("studio_cosmetics")
        .select("id, name, description, currency_price")
        .eq("enabled", true)
        .order("currency_price"),
      supabase.rpc("get_studio_character_state"),
      supabase
        .from("studio_characters")
        .select("id, name, description, currency_price, is_default")
        .eq("enabled", true)
        .order("is_default", { ascending: false })
        .order("currency_price"),
    ]);
    if (stateError) throw stateError;
    if (catalogError) throw catalogError;
    if (characterStateError) throw characterStateError;
    if (characterCatalogError) throw characterCatalogError;
    const state = asRows(stateData)[0];
    const characterState = asRows(characterStateData)[0];
    if (!state) throw new Error("Studio state was empty.");
    if (!characterState) throw new Error("Studio character state was empty.");

    pointsDisplay.textContent = Number(state.points).toLocaleString("vi-VN");
    currencyDisplay.textContent = formatStoreCurrency(state.store_currency);
    exchangePointsInput.max = String(state.points);
    exchangePointsInput.value = String(Math.min(Math.max(Number(state.points), 1), 100));
    exchangeButton.disabled = Number(state.points) < 1;
    currentSkin = skinIds.includes(state.equipped_skin_id) ? state.equipped_skin_id : null;
    ownedSkins = new Set((state.owned_skin_ids || []).filter((id) => skinIds.includes(id)));
    currentCharacter = characterIds.includes(characterState.equipped_character_id)
      ? characterState.equipped_character_id
      : null;
    ownedCharacters = new Set(
      (characterState.owned_character_ids || []).filter((id) => characterIds.includes(id)),
    );
    studioAuthStatus.textContent =
      "Đổi điểm sang xu cửa hàng theo tỷ lệ 100 điểm = 1 xu.";
    renderSkins(catalog || []);
    renderCharacters(characterCatalog || []);
  } catch (error) {
    showError(studioAuthStatus, "Không thể tải dữ liệu cửa hàng.", error);
  }
}

function renderSkins(catalog) {
  skinList.replaceChildren();
  catalog.forEach((skin) => {
    const card = document.createElement("article");
    card.className = "studio-skin-card";
    const swatch = document.createElement("span");
    swatch.className = "studio-skin-swatch";
    swatch.dataset.skin = skin.id;
    swatch.setAttribute("aria-hidden", "true");
    const name = document.createElement("strong");
    name.textContent = skin.name;
    const description = document.createElement("p");
    description.textContent = skin.description;
    const price = document.createElement("span");
    price.className = "studio-skin-price";
    price.textContent = `${formatStoreCurrency(skin.currency_price)} xu`;
    const action = document.createElement("button");
    action.type = "button";
    action.className = "text-button";
    if (currentSkin === skin.id) {
      action.textContent = "Đang dùng";
      action.disabled = true;
    } else if (ownedSkins.has(skin.id)) {
      action.textContent = "Trang bị";
      action.addEventListener("click", () => void equipSkin(skin.id));
    } else {
      action.textContent = "Mua bằng xu";
      action.addEventListener("click", () => void buySkin(skin.id));
    }
    card.append(swatch, name, description, price, action);
    skinList.append(card);
  });
}

function renderCharacters(catalog) {
  characterList.replaceChildren();
  catalog.forEach((character) => {
    if (!characterIds.includes(character.id)) return;
    const card = document.createElement("article");
    card.className = "studio-character-card";
    const portrait = document.createElement("span");
    portrait.className = "studio-character-portrait";
    portrait.dataset.character = character.id;
    portrait.setAttribute("aria-hidden", "true");
    portrait.textContent = characterGlyphs[character.id];
    const name = document.createElement("strong");
    name.textContent = character.name;
    const description = document.createElement("p");
    description.textContent = character.description;
    const price = document.createElement("span");
    price.className = "studio-skin-price";
    price.textContent = character.is_default
      ? "Miễn phí · Có sẵn"
      : `${formatStoreCurrency(character.currency_price)} xu`;
    const action = document.createElement("button");
    action.type = "button";
    action.className = "text-button";
    if (currentCharacter === character.id) {
      action.textContent = "Đang dùng";
      action.disabled = true;
    } else if (ownedCharacters.has(character.id)) {
      action.textContent = "Chọn nhân vật";
      action.addEventListener("click", () => void equipCharacter(character.id));
    } else {
      action.textContent = "Mua bằng xu";
      action.addEventListener("click", () => void buyCharacter(character.id));
    }
    card.append(portrait, name, description, price, action);
    characterList.append(card);
  });
}

async function exchangeStudioPoints() {
  exchangeStatus.textContent = "";
  const points = Number(exchangePointsInput.value);
  const availablePoints = Number(exchangePointsInput.max);
  if (!Number.isSafeInteger(points) || points < 1) {
    exchangeStatus.textContent = "Nhập số điểm nguyên lớn hơn 0.";
    return;
  }
  if (points > availablePoints) {
    exchangeStatus.textContent = "Ví điểm không đủ để đổi số lượng này.";
    return;
  }

  exchangeButton.disabled = true;
  try {
    const { data, error } = await supabase.rpc("exchange_studio_points", {
      p_points: points,
    });
    if (error) throw error;
    const result = asRows(data)[0];
    if (!result) throw new Error("Point exchange returned no wallet balance.");

    exchangeStatus.textContent =
      `Đã đổi ${points.toLocaleString("vi-VN")} điểm thành ` +
      `${formatStoreCurrency(points / 100)} xu cửa hàng.`;
    await loadStudioState();
  } catch (error) {
    exchangeStatus.textContent = error.message?.includes("insufficient_studio_points")
      ? "Ví điểm không đủ để đổi số lượng này."
      : "Không thể đổi điểm; hãy kiểm tra đăng nhập và thử lại.";
    console.error("Could not exchange studio points:", error);
  } finally {
    exchangeButton.disabled = !currentUser || Number(exchangePointsInput.max) < 1;
  }
}

async function buySkin(skinId) {
  shopStatus.textContent = "";
  try {
    const { error } = await supabase.rpc("buy_studio_cosmetic", {
      p_cosmetic_id: skinId,
    });
    if (error) throw error;
    shopStatus.textContent = "Đã mua skin bằng xu. Bạn có thể trang bị ngay.";
    await loadStudioState();
  } catch (error) {
    showError(shopStatus, "Không thể mua skin; hãy kiểm tra số dư xu và đăng nhập.", error);
  }
}

async function buyCharacter(characterId) {
  shopStatus.textContent = "";
  try {
    const { error } = await supabase.rpc("buy_studio_character", {
      p_character_id: characterId,
    });
    if (error) throw error;
    shopStatus.textContent = "Đã mua nhân vật bằng xu. Bạn có thể chọn ngay.";
    await loadStudioState();
  } catch (error) {
    showError(
      shopStatus,
      "Không thể mua nhân vật; hãy kiểm tra số dư xu và đăng nhập.",
      error,
    );
  }
}

async function equipCharacter(characterId) {
  shopStatus.textContent = "";
  try {
    const { error } = await supabase.rpc("equip_studio_character", {
      p_character_id: characterId,
    });
    if (error) throw error;
    document.dispatchEvent(
      new CustomEvent("studio:character-equipped", { detail: { characterId } }),
    );
    shopStatus.textContent = "Đã chọn nhân vật cho cộng đồng và đường chạy.";
    await loadStudioState();
  } catch (error) {
    showError(shopStatus, "Không thể chọn nhân vật.", error);
  }
}

async function equipSkin(skinId) {
  shopStatus.textContent = "";
  try {
    const { error } = await supabase.rpc("equip_studio_cosmetic", {
      p_cosmetic_id: skinId,
    });
    if (error) throw error;
    document.dispatchEvent(new CustomEvent("studio:skin-equipped", { detail: { skinId } }));
    shopStatus.textContent = "Đã trang bị skin cho hồ sơ và nhân vật vượt ải.";
    await loadStudioState();
  } catch (error) {
    showError(shopStatus, "Không thể trang bị skin.", error);
  }
}

async function loadCreatorGames() {
  if (!supabase) {
    publicStatus.textContent = "Danh sách game cần kết nối dịch vụ tài khoản.";
    return;
  }

  publicStatus.textContent = "Đang tải game cộng đồng…";
  try {
    const { data, error } = await supabase.rpc("get_public_creator_games");
    if (error) throw error;
    renderPublicGames(data || []);
    publicStatus.textContent = data?.length
      ? `${data.length} game đã xuất bản`
      : "Chưa có game được xuất bản. Hãy tạo đường chạy đầu tiên!";
  } catch (error) {
    showError(publicStatus, "Không thể tải game cộng đồng.", error);
  }

  if (!currentUser) {
    myGames.replaceChildren();
    return;
  }
  try {
    const { data, error } = await supabase.rpc("get_my_creator_games");
    if (error) throw error;
    renderMyGames(data || []);
  } catch (error) {
    showError(editorStatus, "Không thể tải game của bạn.", error);
  }
}

function renderPublicGames(games) {
  publicGames.replaceChildren();
  games.forEach((game) => {
    const card = document.createElement("article");
    card.className = "creator-game-card";
    const heading = document.createElement("h4");
    heading.textContent = game.title;
    const description = document.createElement("p");
    description.textContent = game.description;
    const details = document.createElement("p");
    details.textContent =
      `${themeLabels[game.theme] || game.theme} · ${game.creator_name || "Thành viên"} · ` +
      `${Number(game.unique_players).toLocaleString("vi-VN")} người chơi`;
    const play = document.createElement("button");
    play.type = "button";
    play.className = "game-button";
    play.textContent = "Chơi";
    play.addEventListener("click", () => void startCreatorGame(game.id));
    card.append(heading, description, details, play);
    publicGames.append(card);
  });
}

function renderMyGames(games) {
  myGames.replaceChildren();
  games.forEach((game) => {
    const card = document.createElement("article");
    card.className = "creator-game-card";
    const heading = document.createElement("h4");
    heading.textContent = game.title;
    const details = document.createElement("p");
    details.textContent =
      `${game.status === "published" ? "Đã xuất bản" : "Bản nháp"} · ` +
      `${Number(game.unique_players).toLocaleString("vi-VN")} người chơi duy nhất`;
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "text-button";
    edit.textContent = "Chỉnh sửa";
    edit.addEventListener("click", () => editGame(game));
    card.append(heading, details, edit);
    myGames.append(card);
  });
}

function editGame(game) {
  activeGameId = game.id;
  titleInput.value = game.title;
  descriptionInput.value = game.description;
  themeInput.value = game.theme;
  items = Array.isArray(game.items) ? [...game.items] : [];
  renderPieces();
  editorStatus.textContent = "Đang chỉnh sửa game đã lưu.";
  newGameButton.hidden = false;
  gameForm.scrollIntoView({ behavior: "smooth", block: "center" });
}

async function saveGame(publish) {
  if (!currentUser) {
    editorStatus.textContent = "Đăng nhập bằng email đã xác minh để lưu game.";
    return;
  }
  if (items.length < 3 || items.length > 12) {
    editorStatus.textContent = "Đường chạy cần từ 3 đến 12 vật phẩm.";
    return;
  }

  editorStatus.textContent = publish ? "Đang xuất bản…" : "Đang lưu bản nháp…";
  saveDraftButton.disabled = true;
  gameForm.querySelector('[type="submit"]').disabled = true;
  try {
    const { data, error } = await supabase.rpc("save_creator_game", {
      p_game_id: activeGameId,
      p_title: titleInput.value.trim(),
      p_description: descriptionInput.value.trim(),
      p_theme: themeInput.value,
      p_items: items,
      p_publish: publish,
    });
    if (error) throw error;
    activeGameId = data;
    editorStatus.textContent = publish ? "Game đã xuất bản." : "Đã lưu bản nháp.";
    newGameButton.hidden = false;
    await Promise.all([loadCreatorGames(), loadStudioState()]);
  } catch (error) {
    showError(editorStatus, "Không thể lưu game.", error);
  } finally {
    saveDraftButton.disabled = false;
    gameForm.querySelector('[type="submit"]').disabled = false;
  }
}

async function startCreatorGame(gameId) {
  playProgress.textContent = "";
  playScene.replaceChildren();
  playPanel.hidden = false;
  playPanel.scrollIntoView({ behavior: "smooth", block: "center" });
  if (!currentUser) {
    playProgress.textContent = "Đăng nhập bằng email đã xác minh để chơi và được tính lượt.";
    return;
  }

  playProgress.textContent = "Đang chuẩn bị đường chạy…";
  try {
    const { data, error } = await supabase.rpc("start_creator_game", {
      p_game_id: gameId,
    });
    if (error) throw error;
    const game = asRows(data)[0];
    if (!game) throw new Error("Creator game session was empty.");
    playTitle.textContent = game.title;
    playDescription.textContent =
      `${game.description} · Tác giả: ${game.creator_name || "Thành viên"}`;
    playState = {
      sessionId: game.session_id,
      theme: game.theme,
      items: Array.isArray(game.items) ? game.items : [],
      step: 0,
      action: null,
      active: true,
    };
    showNextObstacle();
    playTimer = window.setInterval(advanceCreatorRun, 2800);
  } catch (error) {
    playProgress.textContent = "Không thể bắt đầu lượt. Có thể bạn đã chơi game này hôm nay.";
    console.error("Could not start creator game:", error);
  }
}

function showNextObstacle() {
  if (!playState) return;
  const piece = playState.items[playState.step % playState.items.length];
  playState.action = null;
  playScene.replaceChildren();
  const track = document.createElement("div");
  track.className = `creator-play-track theme-${playState.theme}`;
  const obstacle = document.createElement("span");
  obstacle.className = `creator-obstacle obstacle-${piece}`;
  obstacle.textContent = pieceLabels[piece] || "Vật cản";
  track.append(obstacle);
  playScene.append(track);
  const actionLabel = piece === "bird" || piece === "tree" ? "Cúi né" : "Nhảy";
  playProgress.textContent =
    `${playState.step}/8 chặng · ${pieceLabels[piece] || "Vật cản"}: ${actionLabel}.`;
}

function chooseAction(action) {
  if (!playState?.active) return;
  playState.action = action;
  playProgress.textContent = action === "duck" ? "Đã cúi né." : "Đã sẵn sàng nhảy.";
}

async function advanceCreatorRun() {
  if (!playState?.active) return;
  const piece = playState.items[playState.step % playState.items.length];
  const expectedAction = piece === "bird" || piece === "tree" ? "duck" : "jump";
  if (playState.action !== expectedAction) {
    stopCreatorRun("Chưa né đúng vật cản. Lượt này chưa được ghi nhận.");
    return;
  }

  playState.step += 1;
  if (playState.step >= 8) {
    const { sessionId } = playState;
    stopCreatorRun("Đã hoàn thành! Đang xác nhận lượt chơi…");
    try {
      const { data, error } = await supabase.rpc("complete_creator_game", {
        p_session_id: sessionId,
      });
      if (error) throw error;
      const result = asRows(data)[0];
      playProgress.textContent =
        `Hoàn thành! Game có ${Number(result?.unique_players || 0).toLocaleString("vi-VN")} người chơi duy nhất.`;
      document.dispatchEvent(new Event("studio:refresh"));
    } catch (error) {
      showError(playProgress, "Lượt hoàn thành nhưng chưa thể xác nhận.", error);
    }
    return;
  }

  showNextObstacle();
}

function stopCreatorRun(message) {
  window.clearInterval(playTimer);
  playTimer = undefined;
  if (playState) playState.active = false;
  playProgress.textContent = message;
}

document.querySelectorAll(".creator-piece").forEach((button) => {
  button.addEventListener("click", () => {
    if (items.length >= 12) {
      editorStatus.textContent = "Đường chạy tối đa 12 vật phẩm.";
      return;
    }
    items.push(button.dataset.piece);
    editorStatus.textContent = "";
    renderPieces();
  });
});

pieceSequence.addEventListener("dragstart", (event) => {
  const row = event.target.closest(".creator-piece-row");
  if (row && event.dataTransfer) {
    event.dataTransfer.setData("text/plain", row.dataset.index);
    event.dataTransfer.effectAllowed = "move";
  }
});

pieceSequence.addEventListener("dragover", (event) => {
  if (event.target.closest(".creator-piece-row")) event.preventDefault();
});

pieceSequence.addEventListener("drop", (event) => {
  const row = event.target.closest(".creator-piece-row");
  if (!row || !event.dataTransfer) return;
  event.preventDefault();
  const from = Number(event.dataTransfer.getData("text/plain"));
  const to = Number(row.dataset.index);
  if (!Number.isInteger(from) || from < 0 || from >= items.length || from === to) return;
  const [piece] = items.splice(from, 1);
  items.splice(to, 0, piece);
  renderPieces();
});

themeInput.addEventListener("change", renderPieces);
exchangeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void exchangeStudioPoints();
});
saveDraftButton.addEventListener("click", () => void saveGame(false));
gameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void saveGame(true);
});
newGameButton.addEventListener("click", resetEditor);
jumpButton.addEventListener("click", () => chooseAction("jump"));
duckButton.addEventListener("click", () => chooseAction("duck"));
document.addEventListener("keydown", (event) => {
  if (playPanel.hidden || !playState?.active) return;
  if (event.key === " " || event.key === "ArrowUp") {
    event.preventDefault();
    chooseAction("jump");
  } else if (event.key === "ArrowDown") {
    event.preventDefault();
    chooseAction("duck");
  }
});
document.getElementById("creator-play-close").addEventListener("click", () => {
  stopCreatorRun("Đã đóng đường chạy.");
  playPanel.hidden = true;
});

document.addEventListener("studio:refresh", () => {
  void loadStudioState();
  void loadCreatorGames();
});

renderPieces();

if (supabase) {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    showError(studioAuthStatus, "Không thể kiểm tra trạng thái đăng nhập.", error);
  } else {
    currentUser = data.session?.user ?? null;
    void loadStudioState();
    void loadCreatorGames();
  }
  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user ?? null;
    void loadStudioState();
    void loadCreatorGames();
  });
} else {
  void loadStudioState();
  void loadCreatorGames();
}
