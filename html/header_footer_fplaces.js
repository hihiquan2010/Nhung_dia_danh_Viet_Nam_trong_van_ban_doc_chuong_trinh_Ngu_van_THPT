import { menuData } from "../js/data.js";
import {
  attachSiteSearch,
  refreshSiteChromeStylesheet,
  renderSiteFooter,
  renderSiteHeader,
} from "../js/site_chrome.js?v=studio-nav-sections-20261214";

const assetBasePath = "../";

function getFileNameFromUrl(pageUrl) {
  return pageUrl.split("/").pop();
}

function getCurrentPageFileName() {
  const pageName = window.location.pathname
    .replace(/\\/g, "/")
    .split("/")
    .filter(Boolean)
    .pop()
    ?.replace(/\.html$/i, "") || "";
  return `${pageName}.html`.toLowerCase();
}

function getPageUrl(pageFileName) {
  const currentPagePath = window.location.pathname.replace(/\\/g, "/");
  if (currentPagePath.includes("/dia-danh/")) {
    return `/dia-danh/${pageFileName.replace(/\.html$/i, "")}`;
  }
  return currentPagePath.includes("/html/")
    ? `./${pageFileName}`
    : `./html/${pageFileName}`;
}

function createMenuMarkup() {
  let menuMarkup = '<div class="menu-container"><ul class="menu" id="menuList">';

  menuData.forEach((gradeEntry) => {
    menuMarkup += `
      <li>
        <a tabindex="0" id="${gradeEntry.id}">${gradeEntry.grade}</a>
        <ul class="tacPham" id="${gradeEntry.kId}">
    `;

    gradeEntry.works.forEach((literaryWork) => {
      const isLocalWorkPage = literaryWork.link?.startsWith("./html/");
      const workUrl = isLocalWorkPage
        ? getPageUrl(getFileNameFromUrl(literaryWork.link))
        : literaryWork.link;
      const workLinkMarkup = workUrl
        ? `<a href="${workUrl}" target="${isLocalWorkPage ? "_self" : "_blank"}"${isLocalWorkPage ? "" : ' class="require-double-click" rel="noopener noreferrer"'}>${literaryWork.name}</a>`
        : `<a>${literaryWork.name}</a>`;

      menuMarkup += `
        <li tabindex="0">
          ${workLinkMarkup}
          <ul class="diaDanh">
      `;

      literaryWork.places.forEach((place) => {
        const pageFileName = getFileNameFromUrl(place.url);
        menuMarkup += `<li><a href="${getPageUrl(pageFileName)}" target="_self">${place.name}</a></li>`;
      });

      menuMarkup += `
          </ul>
        </li>
      `;
    });

    menuMarkup += `
        </ul>
      </li>
    `;
  });

  return `${menuMarkup}</ul></div>`;
}

function renderWorkPlaces() {
  const introColumn = document.querySelector(".ngb-intro-column");
  const placesContainer = introColumn?.querySelector("[data-work-places]");
  if (!placesContainer) return;

  const currentFileName = getCurrentPageFileName();
  const currentWork = menuData
    .flatMap((gradeEntry) => gradeEntry.works)
    .find(
      (literaryWork) =>
        literaryWork.link?.startsWith("./html/") &&
        getFileNameFromUrl(literaryWork.link).toLowerCase() === currentFileName,
    );

  if (!currentWork) {
    placesContainer.hidden = true;
    return;
  }

  const heading = document.createElement("h2");
  heading.className = "ngb-places-title";
  heading.textContent = `Địa danh trong tác phẩm ${currentWork.name}`;

  const placeList = document.createElement("ul");
  placeList.className = "ngb-places-list";
  placeList.setAttribute("aria-label", `Địa danh trong tác phẩm ${currentWork.name}`);

  currentWork.places.forEach((place) => {
    const listItem = document.createElement("li");
    const placeLink = document.createElement("a");
    placeLink.href = getPageUrl(getFileNameFromUrl(place.url));
    placeLink.textContent = place.name;
    listItem.appendChild(placeLink);
    placeList.appendChild(listItem);
  });

  placesContainer.replaceChildren(heading, placeList);
  placesContainer.hidden = false;
}

function setupMenuInteractions(menuContainer) {
  menuContainer.addEventListener("click", (event) => {
    const workMapLink = event.target.closest("a.require-double-click");

    if (!workMapLink || workMapLink.dataset.clickedOnce) return;

    event.preventDefault();
    workMapLink.dataset.clickedOnce = "true";
    workMapLink.dataset.originalText = workMapLink.innerHTML;
    workMapLink.innerHTML = `${workMapLink.dataset.originalText} <span style="font-size: 0.85em;">(Xác nhận xem bản đồ trực quan ?)</span>`;
    workMapLink.style.color = "red";

    setTimeout(() => {
      workMapLink.dataset.clickedOnce = "";
      workMapLink.innerHTML = workMapLink.dataset.originalText;
      workMapLink.style.color = "";
    }, 3000);
  });

  menuContainer.querySelectorAll(".tacPham .diaDanh a").forEach((placeLink) => {
    if (localStorage.getItem(placeLink.href) === "visited") {
      placeLink.insertAdjacentHTML(
        "beforeend",
        " <span style='color: green; font-size: 0.8em;'>(Đã xem)</span>",
      );
    }

    placeLink.addEventListener("click", () => {
      localStorage.setItem(placeLink.href, "visited");
    });
  });
}

function renderMenu() {
  const menuContainer = document.getElementById("menu");

  if (!menuContainer) return;

  menuContainer.innerHTML = createMenuMarkup();
  setupMenuInteractions(menuContainer);
}

function getAllPlaces() {
  return menuData.flatMap((gradeEntry) =>
    gradeEntry.works.flatMap((literaryWork) =>
      literaryWork.places.map((place) => {
        const pageFileName = getFileNameFromUrl(place.url);

        return {
          name: place.name,
          pageFileName,
          url: getPageUrl(pageFileName),
          workName: literaryWork.name,
          grade: gradeEntry.grade,
        };
      }),
    ),
  );
}

function getCurrentPlace(places) {
  const currentFileName = getCurrentPageFileName();

  return places.find((place) =>
    place.pageFileName.toLowerCase() === currentFileName,
  );
}

function getRandomItem(candidates) {
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function shuffleArray(items) {
  return items.slice().sort(() => Math.random() - 0.5);
}

function getRecommendedPlaces(recommendationCount = 3) {
  const allPlaces = getAllPlaces();
  const currentPlace = getCurrentPlace(allPlaces);

  if (!currentPlace) {
    return shuffleArray(allPlaces).slice(0, recommendationCount);
  }

  const placesFromSameWork = allPlaces.filter(
    (place) =>
      place.workName === currentPlace.workName &&
      place.url !== currentPlace.url,
  );
  const placesFromOtherWorks = allPlaces.filter(
    (place) => place.workName !== currentPlace.workName,
  );
  const recommendations = [];
  const selectedPlaceUrls = new Set([currentPlace.url]);

  for (let index = 0; index < recommendationCount; index += 1) {
    const selectionChance = Math.random();
    const availableFromSameWork = placesFromSameWork.filter(
      (place) => !selectedPlaceUrls.has(place.url),
    );
    const availableFromOtherWorks = placesFromOtherWorks.filter(
      (place) => !selectedPlaceUrls.has(place.url),
    );

    let recommendedPlace = null;

    if (selectionChance < 0.6 && availableFromSameWork.length > 0) {
      recommendedPlace = getRandomItem(availableFromSameWork);
      recommendedPlace.isSameWork = true;
    } else if (availableFromOtherWorks.length > 0) {
      recommendedPlace = getRandomItem(availableFromOtherWorks);
      recommendedPlace.isSameWork = false;
    } else if (availableFromSameWork.length > 0) {
      recommendedPlace = getRandomItem(availableFromSameWork);
      recommendedPlace.isSameWork = true;
    }

    if (recommendedPlace) {
      selectedPlaceUrls.add(recommendedPlace.url);
      recommendations.push(recommendedPlace);
    }
  }

  return recommendations;
}

function renderRecommendations() {
  const recommendedPlaces = getRecommendedPlaces(3);

  if (recommendedPlaces.length === 0) return "";

  const recommendationCardsMarkup = recommendedPlaces
    .map(
      (placeRecommendation) => `
        <div class="recommend-card" onclick="window.location.href='${placeRecommendation.url}'">
          <div class="recommend-badge ${placeRecommendation.isSameWork ? "same-work" : "other-work"}">
            ${placeRecommendation.isSameWork ? "Cùng tác phẩm" : "Gợi ý khám phá"}
          </div>
          <h4 class="recommend-title">${placeRecommendation.name}</h4>
          <p class="recommend-meta">📖 ${placeRecommendation.workName} • <span class="recommend-grade">${placeRecommendation.grade}</span></p>
          <a href="${placeRecommendation.url}" class="recommend-btn">Khám phá ngay ➔</a>
        </div>
      `,
    )
    .join("");

  return `
    <section class="recommendations-container">
      <div class="recommendations-header">
        <h3 class="recommendations-heading">📍 Địa danh đề xuất cho bạn</h3>
        <p class="recommendations-sub">Các địa danh văn học có thể bạn quan tâm</p>
      </div>
      <div class="recommendations-grid">
        ${recommendationCardsMarkup}
      </div>
    </section>
  `;
}

function setupWorkColumnResizer() {
  const layout = document.querySelector(".ngb-layout");
  if (!layout) return;

  const control = document.createElement("div");
  control.className = "ngb-column-resizer";

  const label = document.createElement("label");
  label.htmlFor = "ngb-poem-column-size";
  label.textContent = "Độ rộng cột bài tác phẩm:";

  const slider = document.createElement("input");
  slider.id = "ngb-poem-column-size";
  slider.type = "range";
  slider.min = "0.7";
  slider.max = "1.5";
  slider.step = "0.1";
  slider.value = "1";
  slider.setAttribute("aria-describedby", "ngb-poem-column-size-value");

  const value = document.createElement("output");
  value.id = "ngb-poem-column-size-value";
  value.htmlFor = slider.id;
  value.value = "1.0×";

  slider.addEventListener("input", () => {
    layout.style.setProperty("--ngb-poem-column-size", `${slider.value}fr`);
    value.value = `${Number(slider.value).toFixed(1)}×`;
  });

  control.append(label, slider, value);
  layout.before(control);
}

function setupPoemColumnHeight() {
  const layout = document.querySelector(".ngb-layout");
  const poemColumn = layout?.querySelector(".ngb-poem-column");
  const introColumn = layout?.querySelector(".ngb-intro-column");
  const galleryColumn = layout?.querySelector(".ngb-gallery-column");
  if (!layout || !poemColumn || !introColumn || !galleryColumn) return;

  const poemFlow = poemColumn.querySelector(".ngb-poem-flow");
  const stanzas = poemFlow
    ? Array.from(poemFlow.querySelectorAll(".ngb-stanza"))
    : [];
  const controls = poemFlow?.querySelector(".ngb-poem-controls");
  const progress = controls?.querySelector(".ngb-poem-progress");
  const buttons = controls?.querySelectorAll(".ngb-poem-button");
  let pages = [];
  let currentPage = 0;
  let currentStart = 0;

  const updatePages = (availableHeight) => {
    if (!stanzas.length || !controls || !progress || !buttons?.length) return;

    const previousStart = currentStart;
    const desktopLayout = window.matchMedia("(min-width: 993px)").matches;
    const card = poemColumn.querySelector(".ngb-card");
    const cardStyle = card ? getComputedStyle(card) : null;
    const reservedHeight = cardStyle
      ? parseFloat(cardStyle.paddingTop) +
        parseFloat(cardStyle.paddingBottom) +
        parseFloat(cardStyle.borderTopWidth) +
        parseFloat(cardStyle.borderBottomWidth)
      : 0;
    const contentHeight = desktopLayout
      ? Math.max(0, availableHeight - reservedHeight)
      : Number.POSITIVE_INFINITY;
    const nextPages = [];

    stanzas.forEach((stanza) => {
      stanza.hidden = true;
    });

    let start = 0;
    while (start < stanzas.length) {
      stanzas.forEach((stanza) => {
        stanza.hidden = true;
      });

      let visibleCount = 0;

      for (let index = start; index < stanzas.length; index += 1) {
        stanzas[index].hidden = false;
        if (poemFlow.scrollHeight > contentHeight && visibleCount > 0) {
          stanzas[index].hidden = true;
          break;
        }
        visibleCount += 1;
      }

      nextPages.push({ start, count: visibleCount });
      start += visibleCount;
    }

    pages = nextPages;
    const pageIndex = pages.findIndex(
      (page) =>
        previousStart >= page.start &&
        previousStart < page.start + page.count,
    );
    currentPage = pageIndex >= 0 ? pageIndex : 0;
    showPage(currentPage);
  };

  const showPage = (pageIndex) => {
    if (!pages.length) return;
    currentPage = (pageIndex + pages.length) % pages.length;
    const page = pages[currentPage];
    currentStart = page.start;

    stanzas.forEach((stanza, index) => {
      stanza.hidden = index < page.start || index >= page.start + page.count;
    });

    progress.textContent =
      page.count === 1
        ? `Trang ${page.start + 1}`
        : `Trang ${page.start + 1}–${page.start + page.count}`;
  };

  if (buttons?.length >= 2) {
    buttons[0].addEventListener("click", () => showPage(currentPage - 1));
    buttons[1].addEventListener("click", () => showPage(currentPage + 1));
  }

  const updateHeight = () => {
    const isMobile = window.matchMedia("(max-width: 992px)").matches;

    if (isMobile) {
      poemColumn.style.maxHeight = "";
      if (controls) controls.style.display = "none";
      updatePages(Number.POSITIVE_INFINITY);
      return;
    }

    if (controls) controls.style.display = "";
    const availableHeight = Math.max(
    introColumn.getBoundingClientRect().height,
    galleryColumn.getBoundingClientRect().height,
    );
    poemColumn.style.maxHeight = `${availableHeight}px`;
    updatePages(availableHeight);
  };

  const resizeObserver = new ResizeObserver(updateHeight);
  resizeObserver.observe(introColumn);
  resizeObserver.observe(galleryColumn);
  window.addEventListener("resize", updateHeight);
  updateHeight();
}

document.addEventListener("DOMContentLoaded", () => {
  refreshSiteChromeStylesheet();
  renderSiteHeader(assetBasePath, { includeMenu: true });
  renderMenu();
  renderWorkPlaces();
  renderSiteFooter();
  attachSiteSearch(assetBasePath);
  setupWorkColumnResizer();
  setupPoemColumnHeight();

  const currentFileName = getCurrentPageFileName();

  const isWorkPage = menuData
    .flatMap((gradeEntry) => gradeEntry.works)
    .some((literaryWork) => {
      if (!literaryWork.link) return false;

      const workLinkFileName = getFileNameFromUrl(literaryWork.link).toLowerCase();

      return workLinkFileName === currentFileName;
    });

  if (!isWorkPage) {
    const recommendationsMarkup = renderRecommendations();
    const footerElement = document.getElementById("footer");

    if (recommendationsMarkup) {
      if (footerElement) {
        footerElement.insertAdjacentHTML("beforebegin", recommendationsMarkup);
      } else {
        document.body.insertAdjacentHTML("beforeend", recommendationsMarkup);
      }
    }
  }
});
