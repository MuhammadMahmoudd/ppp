/**
 * Spread on a Pressable whose `onPressIn` must fire the moment the finger lands.
 * The web build otherwise waits 50 ms and drops taps that are shorter than that.
 */
export const pressNow = { delayPressIn: 0, unstable_pressDelay: 0 } as object;
