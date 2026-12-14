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

let currentUser = null;
let currentSkin = null;
let ownedSkins = new Set();
let currentCharacter = null;
let ownedCharacters = new Set();

exchangeButton.disabled = true;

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

async function loadStudioState() {
  if (!supabase || !currentUser) {
    pointsDisplay.textContent = "—";
    currencyDisplay.textContent = "—";
    exchangeButton.disabled = true;
    skinList.replaceChildren();
    characterList.replaceChildren();
    currentSkin = null;
    ownedSkins.clear();
    currentCharacter = null;
    ownedCharacters.clear();
    studioAuthStatus.textContent = supabase
      ? "Đăng nhập bằng email đã xác minh để dùng cửa hàng."
      : "Cửa hàng tạm dừng vì chưa kết nối dịch vụ tài khoản.";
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
    if (!state) throw new Error("Store state was empty.");
    if (!characterState) throw new Error("Character state was empty.");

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
    if (!asRows(data)[0]) throw new Error("Point exchange returned no wallet balance.");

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

exchangeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void exchangeStudioPoints();
});

document.addEventListener("studio:refresh", () => {
  void loadStudioState();
});

async function initStore() {
  if (!supabase) {
    await loadStudioState();
    return;
  }

  const { data, error } = await supabase.auth.getSession();
  if (error) {
    pointsDisplay.textContent = "—";
    currencyDisplay.textContent = "—";
    showError(studioAuthStatus, "Không thể kiểm tra trạng thái đăng nhập.", error);
    return;
  }

  currentUser = data.session?.user ?? null;
  void loadStudioState();
  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = session?.user ?? null;
    void loadStudioState();
  });
}

void initStore();
