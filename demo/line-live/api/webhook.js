import { handleWebhook } from '../lib/core.js';

export default { fetch: (request) => handleWebhook(request) };
