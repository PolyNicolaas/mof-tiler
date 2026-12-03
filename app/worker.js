// Background work, so the page keeps responding (and the spinner keeps turning) on big structures.
import { readCIF } from './structure.js';

self.onmessage = e => {
  const { id, task, text, name } = e.data;
  try {
    if (task === 'readCIF') {
      const st = readCIF(text, name, msg => self.postMessage({ id, progress: msg }));
      self.postMessage({ id, result: st.toData() });
    }
  } catch (err) {
    self.postMessage({ id, error: err.message || String(err) });
  }
};
