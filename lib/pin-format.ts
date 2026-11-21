/**
 * The shape of a PIN, kept apart from lib/pin.ts so screens in the browser
 * can use it without pulling in the code that checks one.
 */

export const PIN_LENGTH = 4;

export const isValidPin = (pin: string) => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
