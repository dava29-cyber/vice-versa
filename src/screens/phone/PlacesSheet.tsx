// My places, opened from the Phone: both partners' places, mine with edit and delete, and "Add a place".
// The sheet closes before the place editor or the map picker opens, so only one sheet is ever on screen.
import { useStore } from '../../store';
import { backend } from '../../backend';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { EmptyState } from '../../components/ui';
import { confirmAsk } from '../../components/Confirm';
import { placeIcon } from '../../game/places';
import { fill, useT } from '../../i18n';

export function PlacesSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const { world, session } = s;
  if (!world) return null;
  const uid = session?.userId ?? '';
  // mine first, then the partner's
  const places = [...world.places].sort((a, b) => Number(b.user_id === uid) - Number(a.user_id === uid));
  return (
    <Sheet onClose={onClose} tall>
      <div className="sheet-body places-sheet">
        <h2 className="display sheet-title">{t.phone.myPlaces}</h2>
        {places.length === 0 ? <EmptyState icon="pin" text={t.phone.placesEmpty} /> : (
          <div className="group">
            {places.map((pl) => {
              const owner = world.profiles.find((p) => p.id === pl.user_id);
              const mine = pl.user_id === uid;
              return (
                <div key={pl.id} className="row-item place-row" style={{ ['--c' as string]: owner?.color ?? '#fff' }}>
                  <span className="row-ico place-ico"><Icon name={placeIcon(pl.kind)} size={18} /></span>
                  <div className="row-main">
                    <div className="row-title ellipsis">{pl.name}</div>
                    <div className="row-detail ellipsis">{mine ? t.common.you : owner?.name}{pl.address && pl.address !== pl.name ? ` · ${pl.address}` : ''}</div>
                  </div>
                  {mine && <>
                    <button className="icon-btn plain" aria-label={t.map.editPlace} onClick={() => { onClose(); s.editPlace({ ...pl }); }}><Icon name="edit" size={17} /></button>
                    <button className="icon-btn plain" aria-label={t.phone.deletePlace} onClick={() => void confirmAsk({ title: fill(t.phone.removeTitle, { title: pl.name }), body: t.phone.placeOffMap, ok: t.phone.remove }).then((ok) => { if (ok) void s.run(() => backend.deletePlace(pl.id)); })}><Icon name="trash" size={17} /></button>
                  </>}
                </div>
              );
            })}
          </div>
        )}
        <button className="btn ghost block places-add" onClick={() => { onClose(); void s.startAddPlace(); }}><Icon name="plus" size={18} /> {t.phone.addPlace}</button>
      </div>
    </Sheet>
  );
}
