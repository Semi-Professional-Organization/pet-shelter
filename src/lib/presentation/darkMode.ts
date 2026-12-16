/**
 * Dark mode is switched off for now (owner, 2026-12-16): the theme buttons are
 * hidden and every visitor gets the light theme, whatever they saved before or
 * their system prefers — hiding the buttons alone would strand them in dark.
 * Set to true to bring back the buttons and the dark theme.
 *
 * A plain module, not a "use client" one, so the root layout (a Server
 * Component) reads the value rather than a client reference.
 */
export const DARK_MODE_ENABLED = false;
