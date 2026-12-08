
/* ==========================================
   CURRENCY CONVERTER
   Основная логика приложения
========================================== */


/* ==========================================
   1. НАСТРОЙКИ И ПЕРЕМЕННЫЕ
========================================== */

// API для получения курсов валют
const API_PRIMARY =
    "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api";

const API_FALLBACK =
    "https://latest.currency-api.pages.dev";

// Названия валют
const currencyNames = {
    USD: "Доллар США",
    EUR: "Евро",
    RUB: "Российский рубль",
    GBP: "Фунт стерлингов",
    CNY: "Китайский юань"
};

// Названия валют в родительном падеже
const currencyNamesGenitive = {
    USD: "доллара США",
    EUR: "евро",
    RUB: "российского рубля",
    GBP: "фунта стерлингов",
    CNY: "китайского юаня"
};

// Кэш курсов, чтобы не загружать одинаковые данные повторно
const ratesCache = new Map();

let currentRate = 0;
let currentRateDate = "";
let activeInput = "from";
let currentPeriod = "month";

let refreshId = 0;


/* ==========================================
   2. ПОЛУЧЕНИЕ HTML ЭЛЕМЕНТОВ
========================================== */

const amountFrom = document.getElementById("amount-from");
const amountTo = document.getElementById("amount-to");

const currencyFrom = document.getElementById("currency-from");
const currencyTo = document.getElementById("currency-to");

const swapButton = document.getElementById("swap-currencies");

const exchangeRateText =
    document.getElementById("exchange-rate-text");

const exchangeChangeValue =
    document.getElementById("exchange-change-value");

const exchangeChangePercent =
    document.getElementById("exchange-change-percent");

const exchangeSource =
    document.querySelector(".exchange-source");

const chartLine = document.querySelector(".chart-line");
const chartValues = document.querySelector(".chart-values");
const chartDates = document.querySelector(".chart-dates");

const periodButtons =
    document.querySelectorAll(".period-button");

const convertButton = document.getElementById("convert-button");

/* ==========================================
   3. ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
========================================== */

// Форматирование чисел
function formatNumber(number, digits = 2) {
    return new Intl.NumberFormat("ru-RU", {
        minimumFractionDigits: 2,
        maximumFractionDigits: digits
    }).format(number);
}


// Получение даты в формате YYYY-MM-DD
function formatDate(date) {
    return date.toISOString().split("T")[0];
}


// Получение даты с отступом в днях
function getDateOffset(days) {
    const date = new Date();

    date.setUTCHours(0, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() - days);

    return date;
}


// Проверка введённой суммы
function getValidAmount(input) {
    const value = Number(input.value);

    return Number.isFinite(value) && value >= 0
        ? value
        : 0;
}


/* ==========================================
   4. ЗАГРУЗКА КУРСОВ ИЗ API
========================================== */

async function fetchRates(baseCurrency, date = "latest") {

    const base = baseCurrency.toLowerCase();

    const cacheKey = `${date}_${base}`;

    // Проверяем кэш
    if (ratesCache.has(cacheKey)) {
        return ratesCache.get(cacheKey);
    }

    const primaryURL =
        `${API_PRIMARY}@${date}/v1/currencies/${base}.json`;

    const fallbackURL =
        `https://${date}.currency-api.pages.dev/v1/currencies/${base}.json`;

    let data;

    try {

        // Основной источник
        let response = await fetch(primaryURL);

        if (!response.ok) {
            throw new Error("Основной API недоступен");
        }

        data = await response.json();

    } catch (error) {

        try {

            // Резервный источник
            const response = await fetch(fallbackURL);

            if (!response.ok) {
                throw new Error("Резервный API недоступен");
            }

            data = await response.json();

        } catch (fallbackError) {

            ratesCache.delete(cacheKey);

            throw new Error("Не удалось загрузить курсы валют");

        }

    }

    ratesCache.set(cacheKey, data);

    return data;
}


/* ==========================================
   5. ПОЛУЧЕНИЕ ИСТОРИЧЕСКОГО КУРСА
========================================== */

// Если нужная дата приходится на выходной
// или день без опубликованного курса,
// ищем ближайший доступный предыдущий день.

async function getHistoricalRate(date, from, to) {

    if (from === to) {
        return {
            rate: 1,
            date: date
        };
    }

    for (let i = 0; i <= 7; i++) {

        const checkDate = new Date(date);

        checkDate.setUTCDate(checkDate.getUTCDate() - i);

        const dateString = formatDate(checkDate);

        try {

            const data = await fetchRates(from, dateString);

            const rate = data[from.toLowerCase()]?.[to.toLowerCase()];

            if (typeof rate === "number" && rate > 0) {

                return {
                    rate: rate,
                    date: data.date || dateString
                };

            }

        } catch (error) {

            // Пробуем предыдущую дату

        }

    }

    throw new Error("Исторический курс не найден");
}


/* ==========================================
   6. ПОЛУЧЕНИЕ ТЕКУЩЕГО КУРСА
========================================== */

async function getCurrentRate(from, to) {

    if (from === to) {
        return {
            rate: 1,
            date: new Date().toISOString().split("T")[0]
        };
    }

    const data = await fetchRates(from);

    const rate = data[from.toLowerCase()]?.[to.toLowerCase()];

    if (typeof rate !== "number" || rate <= 0) {
        throw new Error("Выбранная валюта не найдена в API");
    }

    return {
        rate: rate,
        date: data.date
    };
}


/* ==========================================
   7. ПЕРЕСЧЁТ ВАЛЮТЫ
========================================== */

function calculateConversion() {

    if (currentRate <= 0) {
        return;
    }

    const amount = activeInput === "from"
        ? getValidAmount(amountFrom)
        : getValidAmount(amountTo);

    if (activeInput === "from") {

        const result = amount * currentRate;

        amountTo.value = formatNumber(result, 6);

    } else {

        const result = amount / currentRate;

        amountFrom.value = formatNumber(result, 6);

    }

}


/* ==========================================
   8. ОБНОВЛЕНИЕ ИНФОРМАЦИИ О КУРСЕ
========================================== */

async function updateExchangeInfo(from, to, rate) {

    // Основная информация
    exchangeRateText.textContent =
        `1 ${currencyNames[from]} = ${formatNumber(rate, 4)} ` +
        `${currencyNamesGenitive[to]}`;

    // Источник данных
    exchangeSource.textContent =
        `Источник: Currency API · обновлено ${currentRateDate}`;

    try {

        // Курс примерно месяц назад
        const previousDate = getDateOffset(30);

        const previousData = await getHistoricalRate(
            previousDate,
            from,
            to
        );

        const previousRate = previousData.rate;

        const difference = rate - previousRate;

        const percent = previousRate !== 0
            ? (difference / previousRate) * 100
            : 0;

        const arrow = difference > 0
            ? "↑"
            : difference < 0
                ? "↓"
                : "→";

        // Значение изменения
        exchangeChangeValue.textContent =
            `${arrow} ${formatNumber(Math.abs(difference), 4)} ${to}`;

        // Процент изменения
        exchangeChangePercent.textContent =
            `${Math.abs(percent).toFixed(2).replace(".", ",")}% за месяц`;

        // Цвет показателей
        const color = difference >= 0 ? "#4caf50" : "#ef5350";

        exchangeChangeValue.style.color = color;
        exchangeChangePercent.style.color = color;

    } catch (error) {

        exchangeChangeValue.textContent = "Нет данных";

        exchangeChangePercent.textContent =
            "Изменение за месяц недоступно";

    }

}


/* ==========================================
   9. СОЗДАНИЕ ДАТ ДЛЯ ГРАФИКА
========================================== */

function getChartDates(period) {

    const today = new Date();

    today.setUTCHours(0, 0, 0, 0);

    const dates = [];

    if (period === "month") {

        // Последние 30 дней
        for (let i = 6; i >= 0; i--) {
            const date = new Date(today);

            date.setUTCDate(date.getUTCDate() - i * 5);

            dates.push(date);
        }

    } else if (period === "year") {

        // Последние 12 месяцев
        for (let i = 11; i >= 0; i--) {

            const date = new Date(today);

            date.setUTCMonth(date.getUTCMonth() - i);

            dates.push(date);

        }

    } else {

        // История с 2000 года
        const startDate = new Date("2000-01-01T00:00:00Z");

        for (let i = 0; i < 12; i++) {

            const date = new Date(
                startDate.getTime() +
                (today.getTime() - startDate.getTime()) * i / 11
            );

            dates.push(date);

        }

    }

    return dates;

}


/* ==========================================
   10. ОБНОВЛЕНИЕ ГРАФИКА
========================================== */

async function updateChart(from, to) {

    try {

        chartLine.setAttribute("points", "");

        const dates = getChartDates(currentPeriod);

        // Загружаем исторические курсы
        const results = await Promise.all(

            dates.map(date =>
                getHistoricalRate(date, from, to)
                    .catch(() => null)
            )

        );

        const validResults = results
            .map((result, index) => ({
                ...result,
                requestedDate: dates[index]
            }))
            .filter(result => result && Number.isFinite(result.rate));

        if (validResults.length < 2) {
            throw new Error("Недостаточно данных для графика");
        }

        const values = validResults.map(item => item.rate);

        const minValue = Math.min(...values);
        const maxValue = Math.max(...values);

        // Небольшой отступ от краёв
        const range = maxValue - minValue || maxValue * 0.1 || 1;

        const padding = range * 0.12;

        const chartMin = minValue - padding;
        const chartMax = maxValue + padding;

        const chartHeight = 165;
        const chartWidth = 560;

        // Преобразуем курсы в координаты SVG
        const points = values.map((value, index) => {

            const x = index * chartWidth / (values.length - 1);

            const y = 15 +
                (chartMax - value) /
                (chartMax - chartMin) * chartHeight;

            return `${x.toFixed(2)},${y.toFixed(2)}`;

        });

        chartLine.setAttribute("points", points.join(" "));

        // Обновляем цифры справа
        const labels = chartValues.querySelectorAll("span");

        labels.forEach((label, index) => {

            const value = chartMax -
                (chartMax - chartMin) * index / 3;

            label.textContent = formatNumber(value, 4);

        });

        // Обновляем даты под графиком
        const dateLabels = chartDates.querySelectorAll("span");

        const dateIndexes = [
            0,
            Math.floor((validResults.length - 1) / 3),
            Math.floor((validResults.length - 1) * 2 / 3),
            validResults.length - 1
        ];

        dateLabels.forEach((label, index) => {

            const date = new Date(
                validResults[dateIndexes[index]].requestedDate
            );

            label.textContent = date.toLocaleDateString("ru-RU", {
                day: "numeric",
                month: "short",
                year: currentPeriod === "all" ? "numeric" : undefined
            });

        });

    } catch (error) {

        chartLine.setAttribute("points", "");

        exchangeSource.textContent =
            "Не удалось загрузить историю курса";

        console.error("Ошибка графика:", error);

    }

}


/* ==========================================
   11. ПЕРЕКЛЮЧЕНИЕ ПЕРИОДА ГРАФИКА
========================================== */

periodButtons.forEach(button => {

    button.addEventListener("click", async () => {

        // Убираем активный класс
        periodButtons.forEach(item =>
            item.classList.remove("active")
        );

        // Добавляем активный класс выбранной кнопке
        button.classList.add("active");

        currentPeriod = button.dataset.period;

        // Обновляем график
        await updateChart(
            currencyFrom.value,
            currencyTo.value
        );

    });

});


/* ==========================================
   12. СМЕНА ВАЛЮТ МЕСТАМИ
========================================== */

swapButton.addEventListener("click", async () => {

    const oldFrom = currencyFrom.value;
    const oldTo = currencyTo.value;

    const oldAmountFrom = amountFrom.value;
    const oldAmountTo = amountTo.value;

    // Меняем валюты
    currencyFrom.value = oldTo;
    currencyTo.value = oldFrom;

    // Меняем суммы
    amountFrom.value = oldAmountTo;
    amountTo.value = oldAmountFrom;

    activeInput = "from";

    // Загружаем новый курс
    await refreshAll();

});


/* ==========================================
   13. ИЗМЕНЕНИЕ СУММЫ
========================================== */

amountFrom.addEventListener("input", () => {

    activeInput = "from";

    calculateConversion();

});


amountTo.addEventListener("input", () => {

    activeInput = "to";

    calculateConversion();

});


/* ==========================================
   14. ИЗМЕНЕНИЕ ВАЛЮТ
========================================== */

currencyFrom.addEventListener("change", () => {

    activeInput = "from";

    refreshAll();

});


currencyTo.addEventListener("change", () => {

    activeInput = "from";

    refreshAll();

});

convertButton.addEventListener("click", () => {

    // Источником всегда является левое поле
    activeInput = "from";

    // Выполняем конвертацию
    calculateConversion();



/* ==========================================
   15. ГЛАВНОЕ ОБНОВЛЕНИЕ ПРИЛОЖЕНИЯ
========================================== */

async function refreshAll() {

    const requestId = ++refreshId;

    const from = currencyFrom.value;
    const to = currencyTo.value;

    exchangeSource.textContent = "Загрузка курсов...";

    try {

        // Получаем актуальный курс
        const result = await getCurrentRate(from, to);

        // Проверяем, не появился ли более новый запрос
        if (requestId !== refreshId) return;

        currentRate = result.rate;
        currentRateDate = result.date;

        // Пересчитываем валюту
        calculateConversion();

        // Обновляем информацию
        await updateExchangeInfo(from, to, currentRate);

        if (requestId !== refreshId) return;

        // Обновляем график
        await updateChart(from, to);

    } catch (error) {

        if (requestId !== refreshId) return;

        exchangeSource.textContent =
            "Ошибка загрузки курсов. Проверь подключение к интернету.";

        console.error("Ошибка конвертера:", error);

    }

}


/* ==========================================
   16. ЗАПУСК ПРИЛОЖЕНИЯ
========================================== */

// Загружаем данные сразу после открытия страницы

refreshAll();
