export function formatPrice(value) {
    if (value === null || value === undefined || value === "") {
        return "";
    }
    const number = Number(value);
    if (Number.isNaN(number)) {
        return String(value);
    }
    return Number.isInteger(number) ? `${number} zł` : `${number.toFixed(2).replace(".", ",")} zł`;
}

export function formatPriceRange(minPrice, maxPrice) {
    if (minPrice != null && maxPrice != null) {
        return `${formatPrice(minPrice).replace(" zł", "")}–${formatPrice(maxPrice)}`;
    }
    if (minPrice != null) {
        return `od ${formatPrice(minPrice)}`;
    }
    if (maxPrice != null) {
        return `do ${formatPrice(maxPrice)}`;
    }
    return "wycena indywidualna";
}

export function formatDate(isoDate) {
    if (!isoDate) {
        return "";
    }
    const parts = String(isoDate).slice(0, 10).split("-");
    if (parts.length !== 3) {
        return isoDate;
    }
    return `${parts[2]}.${parts[1]}.${parts[0]}`;
}
