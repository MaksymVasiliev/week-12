// Тести «Картотеки». Запуск: відкрийте tests.html (через GitHub Pages або локальний сервер).
// Кожен тест отримує свіжий екран із застосунком (page). Корисне:
//   page.$(sel), page.$$(sel), page.text(sel), page.click(sel), page.realClick(sel),
//   page.type(sel, value), page.check(sel, true/false), page.submit(sel),
//   await page.waitFor(sel | fn, ms), await page.waitReady(), await page.reload(),
//   page.mock(urlPattern, { status, body, delay, error }), page.requests, page.storage
// Перевірки: expect(x).toBe / toEqual / toBeTruthy / toExist / toContain / toHaveLength /
//   toHaveClass / toMatch / toBeDisabled / toBeVisible / toBeGreaterThan, і .not перед будь-якою.

describe("Завантаження", () => {
  it("на старті показує 20 карток", async (page) => {
    await page.waitReady();
    expect(page.$$(".card")).toHaveLength(20);
  });

  it("у кожної картки є картинка з alt, ім'я і data-id", async (page) => {
    await page.waitReady();
    const card = page.$(".card");
    expect(card).toExist();
    expect(card.dataset.id).toBeTruthy();
    expect(card.querySelector(".name")).toExist();
    expect(card.querySelector("img").alt).toBe(page.text(card.querySelector(".name")));
  });

  it("картинку в картці видно", async (page) => {
    await page.waitReady();
    const img = page.$(".card img");
    // своя картинка 10×10, щоб тест не залежав від мережі
    img.src = "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='10'/>";
    await img.decode();
    expect(img.getBoundingClientRect().height).toBeGreaterThan(0);
  });
});

describe("Індикатор завантаження", () => {
  it("поки відповідь іде, видно «Завантаження…», а не старі картки", async (page) => {
    await page.waitReady();
    page.click("#next");
    expect(page.text(".loading")).toBe("Завантаження…");
    expect(page.$(".card")).not.toExist();
    await page.waitFor(".card");
    expect(page.$(".loading")).not.toExist();
  });
});

describe("Пошук", () => {
  it("«rick» показує лише Ріків", async (page) => {
    await page.waitReady();
    page.type("#search", "rick");
    page.submit("#search-form");
    await page.waitFor(() => page.$$(".card").length && page.$$(".card .name").every((n) => /rick/i.test(n.textContent)));
    expect(page.$$(".card").length).toBeGreaterThan(0);
  });

  it("неіснуюче ім'я → «Нічого не знайдено», без помилки", async (page) => {
    await page.waitReady();
    page.type("#search", "zzzz");
    page.submit("#search-form");
    await page.waitFor(".empty");
    expect(page.text(".empty")).toBe("Нічого не знайдено");
    expect(page.$(".error")).not.toExist();
  });

  it("новий пошук починається з першої сторінки", async (page) => {
    await page.waitReady();
    page.click("#next");
    await page.waitFor(() => page.$(".card").dataset.id === "21");
    page.type("#search", "summer"); // результатів на одну сторінку
    page.submit("#search-form");
    await page.waitFor(() => /summer/i.test(page.text(".card .name")) || page.$(".empty"));
    expect(page.text("#page-info")).toContain("сторінка 1");
  });

  it("один сабміт пошуку — один запит, навіть після перемальовувань", async (page) => {
    await page.waitReady();
    page.click(".card"); // вибір картки перемальовує екран
    page.click(".card");
    const before = page.requests.length;
    page.submit("#search-form");
    await page.wait(100);
    expect(page.requests.length - before).toBe(1);
  });
});

describe("Безпека", () => {
  it("HTML в імені показується текстом і не виконується", async (page) => {
    await page.waitReady();
    const name = "<img src=x onerror=\"window.hacked=1\">Rick";
    page.mock(/name=rick/, { body: { info: { next: null, prev: null, pages: 1 }, results: [{ id: 1, name, status: "Alive", species: "Human", image: "" }] } });
    page.type("#search", "rick"); page.submit("#search-form");
    await page.waitFor(() => page.$$(".card").length === 1);
    expect(page.text(".card .name")).toBe(name);
    expect(page.$(".card .name img")).not.toExist();
  });
});

describe("Порядок відповідей", () => {
  const one = (name) => ({ info: { next: null, prev: null, pages: 1 }, results: [{ id: 1, name, status: "Alive", species: "Human", image: "" }] });

  it("повільна перша відповідь не перекриває швидку другу", async (page) => {
    await page.waitReady();
    page.mock(/name=rick/, { delay: 800, body: one("Rick") });
    page.mock(/name=morty/, { delay: 50, body: one("Morty") });
    page.type("#search", "rick"); page.submit("#search-form");
    page.type("#search", "morty"); page.submit("#search-form");
    await page.wait(1200);
    expect(page.text(".card .name")).toBe("Morty");
  });
});

describe("Фільтр за статусом", () => {
  const shown = (page) => page.$$(".card").filter((c) => page.visible(c)).map((c) => page.text(c.querySelector(".meta")).split(" ")[0]);

  it("шукає серед усіх персонажів і починає з першої сторінки", async (page) => {
    await page.waitReady();
    page.click("#next");
    await page.waitFor(() => page.$(".card") && page.$(".card").dataset.id === "21");
    page.select("#status-filter", "dead");
    await page.waitFor(() => shown(page).length === 20 && shown(page).every((s) => s === "Dead"), 3000);
    expect(page.text("#page-info")).toContain("сторінка 1 з");
  });

  it("не злітає після кліку по картці", async (page) => {
    await page.waitReady();
    page.select("#status-filter", "dead");
    await page.waitFor(() => shown(page).length && shown(page).every((s) => s === "Dead"));
    page.click(page.$$(".card").find((c) => page.visible(c)).querySelector(".fav"));
    expect(shown(page).filter((s) => s !== "Dead")).toEqual([]);
  });
});

describe("Випадковий персонаж", () => {
  it("показує рівно одну картку", async (page) => {
    await page.waitReady();
    page.click("#random");
    await page.waitFor(() => page.$(".card") || page.$(".error"));
    expect(page.$(".error")).not.toExist();
    expect(page.$$(".card")).toHaveLength(1);
  });
});

describe("Пагінація", () => {
  it("«Назад» вимкнена на першій сторінці", async (page) => {
    await page.waitReady();
    expect(page.$("#prev")).toBeDisabled();
    expect(page.$("#next")).not.toBeDisabled();
  });

  it("номер сторінки збігається з показаною", async (page) => {
    await page.waitReady();
    expect(page.text("#page-info")).toBe("сторінка 1 з 42");
    page.click("#next");
    await page.waitFor(() => page.$(".card").dataset.id === "21");
    expect(page.text("#page-info")).toBe("сторінка 2 з 42");
  });

  it("«Далі» одразу запитує другу сторінку, а не поточну", async (page) => {
    await page.waitReady();
    const before = page.requests.length;
    page.click("#next");
    await page.waitFor(() => page.$(".card").dataset.id === "21");
    const urls = page.requests.slice(before).map((r) => r.url);
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((u) => !/[?&]page=2(&|$)/.test(u))).toEqual([]);
  });

  it("«Далі» не відправляє форму пошуку: один клік — один запит", async (page) => {
    await page.waitReady();
    const before = page.requests.length;
    page.click("#next");
    await page.waitFor(() => page.$(".card").dataset.id === "21");
    expect(page.requests.length - before).toBe(1);
  });
});

describe("Обрані", () => {
  it("★ додає і прибирає з обраних", async (page) => {
    await page.waitReady();
    const card = page.$(".card");
    page.click(card.querySelector(".fav"));
    expect(page.$(".card")).toHaveClass("favorite");
    page.click(page.$(".card .fav"));
    expect(page.$(".card")).not.toHaveClass("favorite");
  });

  it("картка в обраних підсвічується", async (page) => {
    await page.waitReady();
    const plain = page.win.getComputedStyle(page.$(".card")).backgroundColor;
    page.click(".card .fav");
    expect(page.$(".card")).toHaveClass("favorite");
    expect(page.win.getComputedStyle(page.$(".card")).backgroundColor).not.toBe(plain);
  });

  it("лічильник обраних оновлюється одразу", async (page) => {
    await page.waitReady();
    expect(page.text("#fav-count")).toBe("обраних: 0");
    page.click(".card .fav");
    expect(page.text("#fav-count")).toBe("обраних: 1");
  });

  it("обрані переживають перезавантаження", async (page) => {
    await page.waitReady();
    page.click(page.$(".card .fav"));
    await page.reload();
    expect(page.$(".card")).toHaveClass("favorite");
  });
});

describe("Лише обрані", () => {
  it("клік по підпису «лише обрані» перемикає чекбокс", async (page) => {
    await page.waitReady();
    page.click("#app label");
    expect(page.$("#only-favorites").checked).toBeTruthy();
  });

  it("увімкнений фільтр показує обрану картку", async (page) => {
    await page.waitReady();
    page.click(".card .fav");
    page.check("#only-favorites", true);
    expect(page.$$(".card")).toHaveLength(1);
    expect(page.$(".card")).toHaveClass("favorite");
  });

  it("вимкнений фільтр повертає всі картки", async (page) => {
    await page.waitReady();
    page.click(".card .fav");
    page.check("#only-favorites", true);
    page.check("#only-favorites", false);
    expect(page.$$(".card")).toHaveLength(20);
    expect(page.$("#only-favorites").checked).toBeFalsy();
  });
});

describe("Вибір картки", () => {
  it("клік по імені чи картинці обирає картку", async (page) => {
    await page.waitReady();
    page.click(".card .name");
    expect(page.$(".card")).toHaveClass("selected");
    page.click(page.$$(".card img")[1]);
    expect(page.$$(".card")[1]).toHaveClass("selected");
  });

  it("справжній клік мишею по імені не перехоплюється шаром зверху", async (page) => {
    await page.waitReady();
    page.$(".card .name").scrollIntoView({ block: "center" });
    page.realClick(".card .name");
    expect(page.$(".card")).toHaveClass("selected");
  });
});

describe("Нотатки", () => {
  it("порожня нотатка → «Введіть нотатку»", async (page) => {
    await page.waitReady();
    page.click(page.$(".card"));
    page.type("#note-form [name=note]", "");
    page.submit("#note-form");
    expect(page.text(".error")).toBe("Введіть нотатку");
  });

  it("нотатка з'являється в обраної картки, а не в першої", async (page) => {
    await page.waitReady();
    page.click(page.$$(".card")[1]);
    page.type("#note-form [name=note]", "привіт");
    page.submit("#note-form");
    expect(page.text(page.$$(".card")[1].querySelector(".note"))).toBe("привіт");
    expect(page.$$(".card")[0].querySelector(".note")).not.toExist();
  });

  it("нотатка переживає перезавантаження", async (page) => {
    await page.waitReady();
    page.click(".card");
    page.type("#note-form [name=note]", "привіт");
    page.submit("#note-form");
    await page.reload();
    expect(page.text(".card .note")).toBe("привіт");
  });
});

describe("Помилка мережі", () => {
  it("без мережі показує помилку, а не вічне завантаження", async (page) => {
    await page.waitReady();
    page.mock("/api/character", { error: true });      // будь-який наступний запит «падає»
    page.type("#search", "rick");
    page.submit("#search-form");
    await page.waitFor(".error", 3000);
    expect(page.$(".loading")).not.toExist();
  });
});
