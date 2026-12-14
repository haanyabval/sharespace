// Resolve a wall-clock minute to zero, one or two UTC instants using the server's IANA data.
export class RequestError extends Error {
    constructor(message, status = 400) {
        super(message);
        this.status = status;
    }
}

export function resolveTime({ date, time, zone }) {
    if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) ||
        typeof time !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) ||
        typeof zone !== "string" || zone.length > 80 || !/^[A-Za-z][A-Za-z_0-9+\-/]*$/.test(zone)) {
        throw new RequestError("Choose a date, time and time zone.");
    }
    const wall = Date.parse(date + "T" + time + ":00Z");
    if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 10) !== date) {
        throw new RequestError("Choose a valid calendar date.");
    }
    let formatter;
    try {
        formatter = new Intl.DateTimeFormat("en-CA", {
            timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", hourCycle: "h23"
        });
    } catch {
        throw new RequestError("Choose a recognized time zone.");
    }
    function localClock(instant) {
        const parts = Object.fromEntries(formatter.formatToParts(instant).map(p => [p.type, p.value]));
        return Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    }

    // Sample both sides of a clock change, then round-trip every candidate.
    const hour = 3600000;
    const offsets = new Set([-36, 0, 36].map(h => {
        const at = wall + h * hour;
        return localClock(at) - at;
    }));
    const options = [...offsets].map(offset => wall - offset)
        .filter(at => localClock(at) === wall).sort((a, b) => a - b);
    if (!options.length) throw new RequestError("That time is skipped when the clocks change. Choose another time.");
    return options;
}
