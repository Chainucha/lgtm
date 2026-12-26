import { createCn } from 'cn/config';

/** Without these names, `cn` takes "text-label" for a colour and drops it beside "text-primary-foreground". */
export const cn = createCn({ extend: { classGroups: { 'font-size': [{ text: ['headline', 'title', 'lead', 'body', 'label', 'small'] }] } } });
