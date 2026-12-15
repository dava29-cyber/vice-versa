import type { GameApi } from './Arcade';
export function PoolGame({ api }: { api: GameApi }) { return <div>{api.match.id}</div>; }
