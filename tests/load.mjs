// 브라우저 없이 js/core의 파일을 불러와 시험한다 (index.html과 같은 순서)
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const CORE = ['util', 'economy', 'bank', 'questions', 'run', 'learn'];
export function loadCore() {
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error() {} } });
  for (const f of CORE) vm.runInContext(readFileSync(join(root, 'js/core', f + '.js'), 'utf8'), ctx, { filename: f + '.js' });
  // const로 선언한 것은 전역 객체에 붙지 않으므로 이름으로 꺼낸다
  return new Proxy({}, { get: (_, name) => vm.runInContext(String(name), ctx) });
}
