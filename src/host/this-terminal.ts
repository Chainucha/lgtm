/** The terminal this process runs in, or null outside Orca. Kept apart, so the lgtm command starts fast. */
export const thisTerminal = () => process.env.ORCA_TERMINAL_HANDLE ?? null;
