import { useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Sheet } from './Sheet';
import { Icon } from './Icon';
import { PLACE_KINDS } from '../game/places';

/** Name a picked spot and choose what kind of place it is. */
export function PlaceSheet() {
  const s = useStore();
  const d = s.placeDraft!;
  const [name, setName] = useState(d.id ? d.name : '');
  const [kind, setKind] = useState(d.kind);
  const close = () => s.editPlace(null);
  const save = async () => {
    const fields = { name: name.trim(), kind, lat: d.lat, lng: d.lng, address: d.address };
    await s.run(() => (d.id ? backend.updatePlace(d.id, fields) : backend.addPlace(fields)), d.id ? 'Place saved' : 'Place added to the map');
    close();
  };
  return (
    <Sheet onClose={close}>
      <div className="sheet-body place-sheet">
        <div className="display" style={{ fontSize: 28 }}>{d.id ? 'Edit place' : 'New place'}</div>
        <div className="row dim" style={{ gap: 6, marginTop: 4 }}><Icon name="pin" size={16} /> <span className="ellipsis">{d.address || 'Dropped pin'}</span></div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="field"><label>Name</label>
            <input className="input" maxLength={40} placeholder="e.g. Office" value={name} onChange={(e) => setName(e.target.value)} data-autofocus /></div>
          <div className="field"><label>Kind</label>
            <div className="chips">
              {PLACE_KINDS.map((k) => (
                <button key={k.id} className={`chip ${kind === k.id ? 'on' : ''}`} onClick={() => setKind(k.id)}><Icon name={k.icon} size={15} /> {k.label}</button>
              ))}
            </div>
          </div>
          <button className="btn primary block" disabled={!name.trim()} onClick={save}>{d.id ? 'Save' : 'Add to my places'}</button>
        </div>
      </div>
    </Sheet>
  );
}
