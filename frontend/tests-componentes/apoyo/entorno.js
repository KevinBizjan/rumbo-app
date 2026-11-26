import { enableAutoUnmount } from '@vue/test-utils';
import { afterEach, beforeEach, vi } from 'vitest';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  sessionStorage.clear();
});

// Se registra al final para que desmonte antes de restaurar los relojes: los componentes limpian sus intervalos.
enableAutoUnmount(afterEach);
