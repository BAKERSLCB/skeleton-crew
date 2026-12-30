import { afterEach } from 'vitest';

// Fights are simulated without a pause. After a minute of them in one file, Vitest loses touch with the worker and
// fails a run in which every test passed. A breath after each test lets it answer.
afterEach(() => new Promise<void>(done => setTimeout(done)));
