import { canonicalMessageSequence, mergeVersionedMessageFields } from './thread-message-merge.js';
import { mountWorkPage } from './work.js';

mountWorkPage({
  auth: window.SidekickAuth,
  document,
  window,
  canonicalMessageSequence,
  mergeVersionedMessageFields,
  errorCopy: window.SidekickClientContracts.errorCopy,
});
