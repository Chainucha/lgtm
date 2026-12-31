/** The terminal this process runs in, or null outside Orca. Kept apart, so the lgtm command starts fast. */
export const thisTerminal = () => process.env.ORCA_TERMINAL_HANDLE ?? null;
/**
 * The process of the Claude chat that runs this command or hook, or null. CLAUDE_CODE_SESSION_ID can be the wrong chat after "claude --resume" without an id.
 */
export const thisChat = () => Number(process.env.CLAUDE_PID) || null;
