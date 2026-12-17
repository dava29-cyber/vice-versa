import { useState } from 'react';
import { ShareToChat } from './ShareToChat';
import { useStore } from '../store';
import { backend } from '../backend';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { PLACE_KINDS } from '../game/places';
import { useT } from '../i18n';

/** Name a picked spot and choose what kind of place it is. */
export function PlaceSheet() {
  const t = useT();
  const s = useStore();
  const d = s.placeDraft!;
  const [name, setName] = useState(d.id ? d.name : '');
  const [kind, setKind] = useState(d.kind);
  const close = () => s.editPlace(null);
  const save = async () => {
    const fields = { name: name.trim(), kind, lat: d.lat, lng: d.lng, address: d.address };
    await s.run(() => (d.id ? backend.updatePlace(d.id, fields) : backend.addPlace(fields)), d.id ? t.map.placeSaved : t.map.placeAdded);
    close();
  };
  return (
    <Sheet onClose={close}>
      <div className="sheet-body place-sheet">
        <div className="display" style={{ fontSize: 28 }}>{d.id ? t.map.editPlace : t.map.newPlace}</div>
        <div className="row dim" style={{ gap: 6, marginTop: 4 }}><Icon name="pin" size={16} /> <span className="ellipsis">{d.address || t.composer.droppedPin}</span></div>
        {d.id && <div className="sheet-share"><ShareToChat type="place" id={d.id} title={d.name} /></div>}
        <div className="col" style={{ marginTop: 12 }}>
          <div className="field"><label>{t.map.name}</label>
            <input className="input" maxLength={40} placeholder={t.map.namePh} value={name} onChange={(e) => setName(e.target.value)} data-autofocus /></div>
          <div className="field"><label>{t.map.kind}</label>
            <div className="chips">
              {PLACE_KINDS.map((k) => (
                <button key={k.id} className={`chip ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}><Icon name={k.icon} size={15} /> {k.label}</button>
              ))}
            </div>
          </div>
          <button className="btn primary block" disabled={!name.trim()} onClick={save}>{d.id ? t.common.save : t.map.addMine}</button>
        </div>
      </div>
    </Sheet>
  );
}
