import { useEffect, useMemo, useState } from 'react';
import { useBusy } from '../lib/useBusy';
import { NextUp } from './CalendarView';
import { useStore } from '../store';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Icon, SHOP_ICONS } from '../components/Icon';
import { Photo } from '../components/Photo';
import { Sheet } from '../components/Sheet';
import { RoomPreview } from './Safehouse';
import { gameThumb } from '../arcade/art';
import { arcadeNews } from '../arcade/news';
import { confirmAsk } from '../components/Confirm';
import { PhotoInput } from '../components/PhotoInput';
import { canAfford, daysTogether, playerIds } from '../game/stats';
import { formatCash } from '../game/progression';
import { CAT } from '../game/categories';
import { recipientsOf } from '../game/missionFlow';
import { enablePush, pushState, type PushState, isIos, isStandalone } from '../lib/push';
import { isMuted, setMuted, sfx } from '../lib/sound';
import type { ShopItem } from '../game/types';
import { placeIcon } from '../game/places';
import { giftState } from '../game/gifts';
import { LanguagePicker } from '../components/LanguagePicker';
import { setLang, useT } from '../i18n';

const COLORS = ['#ff7eb6', '#ffa26b', '#ffd47a', '#6ff2b2', '#6fe3e8', '#5ec8ff', '#b99bff', '#ffffff'];

export function PhoneScreen() {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const [shopTab, setShopTab] = useState<'buy' | 'mine'>('buy');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [push, setPush] = useState<PushState>('off');
  const [muted, setMute] = useState(isMuted());
  const [lightbox, setLightbox] = useState<string | null>(null);
  const uid = session?.userId ?? '';
  const news = useMemo(() => (world ? arcadeNews(world.games, uid, partner?.name ?? 'Your partner') : null), [world, uid, partner]);
  const arcadeLine = news?.text ?? 'Sea Battle, 8-Ball and Skyline. Play each other.';
  const ArcadeBadge = () => (
    <span className="arcade-badge">
      <img className="room-preview" src={gameThumb('pool')} alt="" />
      {news && news.count > 0 && <span className="badge">{news.count}</span>}
    </span>
  );

  useEffect(() => { void pushState().then(setPush); }, []);

  const memories = useMemo(
    () => (world?.missions ?? []).filter((m) => m.status === 'completed' && m.proof_path)
      .sort((a, b) => Date.parse(b.completed_at ?? '') - Date.parse(a.completed_at ?? '')),
    [world],
  );
  if (!world || !me) return null;

  const days = daysTogether(world.crew.started_on);
  const theirShop = world.shop.filter((i) => i.owner !== uid);
  const myShop = world.shop.filter((i) => i.owner === uid);
  const myVouchers = world.purchases.filter((p) => p.buyer === uid && p.status === 'owned');
  const owed = world.purchases.filter((p) => p.seller === uid && p.status === 'owned');
  const myGifts = world.gifts.filter((g) => g.recipient === uid && giftState(g, world) === 'unlocked');
  const owedGifts = world.gifts.filter((g) => g.giver === uid && giftState(g, world) === 'unlocked');
  // one tap, one purchase; the partner hears about it only once the server agreed
  const [, guard] = useBusy();
  const cashInGift = (id: string, text: string, giver: string) => guard(async () => {
    if (!(await confirmAsk({ title: `Cash in “${text}” now?`, body: 'Your partner gets a heads-up to make it happen.', ok: 'Cash in', tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.redeemGift(id); return true; }, 'Gift cashed in');
    if (ok) void backend.notify(giver, '🎁 Gift cashed in', `${me.name} is cashing in “${text}”. Time to deliver!`);
  });

  const buy = (item: ShopItem) => guard(async () => {
    if (!canAfford(world, uid, item.price)) { s.toast(`Not enough cash. You need ${formatCash(item.price)}.`, 'bad'); return; }
    if (!(await confirmAsk({ title: `Buy “${item.title}”?`, body: `${formatCash(item.price)} of mission cash.`, ok: 'Buy', tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.buyItem(item.id); return true; }, 'Purchased! Find it in your vouchers.');
    if (!ok) return;
    sfx.cash();
    void backend.notify(item.owner, 'Reward purchased 💸', `${me.name} bought “${item.title}”`);
  });
  const redeem = (id: string, title: string, seller: string) => guard(async () => {
    if (!(await confirmAsk({ title: `Cash in “${title}” now?`, body: 'Your partner gets a heads-up to make it happen.', ok: 'Cash in', tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.redeem(id); return true; }, 'Voucher cashed in');
    if (ok) void backend.notify(seller, 'Voucher cashed in', `${me.name} is cashing in “${title}”. Time to deliver!`);
  });

  return (
    <div className="screen phone-screen">
      <div className="phone-status hud">
        <span>{world.crew.name}</span>
        {days != null && <span className="sunset-text">Day {days.toLocaleString()} together</span>}
      </div>

      <div className="card profile-card rise">
        <Avatar p={me} size={72} level={totals?.level.level} />
        <div className="grow">
          <div className="display" style={{ fontSize: 30 }}>{me.name}</div>
          <div className="hud dim">{me.title || 'No title yet'}</div>
          {partner ? (
            <div className="row hud" style={{ gap: 6, marginTop: 6, fontSize: 14 }}><Avatar p={partner} size={22} /> Crew with {partner.name}</div>
          ) : (
            <div className="invite">
              <div className="hud dim" style={{ fontSize: 12 }}>Invite your partner with this code</div>
              <button className="display invite-code" onClick={() => { void navigator.clipboard?.writeText(world.crew.invite_code); s.toast('Code copied'); }}>{world.crew.invite_code} <Icon name="copy" size={18} /></button>
            </div>
          )}
        </div>
        <button className="icon-btn" onClick={() => setEditing(true)} aria-label="Edit profile"><Icon name="edit" size={18} /></button>
      </div>

      <NextUp />

      <button className="card safehouse-card rise" onClick={() => s.openSafehouse(true)} aria-label="Open the safehouse">
        <RoomPreview world={world} />
        <div className="safehouse-card-text">
          <div className="display" style={{ fontSize: 24 }}>Safehouse</div>
          <div className="dim" style={{ fontSize: 14 }}>Your place together. Decorate it with mission cash.</div>
        </div>
        <Icon name="chevron" />
      </button>

      <button className="card safehouse-card arcade-card-btn rise" onClick={() => s.openArcade({ view: 'hub' })} aria-label="Open the arcade">
        <ArcadeBadge />
        <div className="safehouse-card-text">
          <div className="display" style={{ fontSize: 24 }}>Arcade</div>
          <div className="dim" style={{ fontSize: 14 }}>{arcadeLine}</div>
        </div>
        <Icon name="chevron" />
      </button>

      <div className="section-title">My places</div>
      <div className="col places">
        {world.places.length === 0 && <div className="dim" style={{ fontSize: 14 }}>Add the places in your life (work, gym, your favourite spot) and they show up on the map.</div>}
        {world.places.map((pl) => {
          const owner = world.profiles.find((p) => p.id === pl.user_id);
          const mine = pl.user_id === uid;
          return (
            <div key={pl.id} className="place-row card" style={{ ['--c' as string]: owner?.color ?? '#fff' }}>
              <span className="place-ico"><Icon name={placeIcon(pl.kind)} size={18} /></span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }} className="ellipsis">{pl.name}</div>
                <div className="dim ellipsis" style={{ fontSize: 13 }}>{mine ? 'You' : owner?.name}{pl.address && pl.address !== pl.name ? ` · ${pl.address}` : ''}</div>
              </div>
              {mine && <>
                <button className="icon-btn sm" aria-label="Edit place" onClick={() => s.editPlace({ ...pl })}><Icon name="edit" size={15} /></button>
                <button className="icon-btn sm" aria-label="Delete place" onClick={() => void confirmAsk({ title: `Remove “${pl.name}”?`, body: 'It comes off the map for both of you.', ok: 'Remove' }).then((ok) => { if (ok) void s.run(() => backend.deletePlace(pl.id)); })}><Icon name="trash" size={15} /></button>
              </>}
            </div>
          );
        })}
        <button className="btn ghost block" onClick={() => void s.startAddPlace()}><Icon name="plus" size={18} /> Add a place</button>
      </div>

      <div className="section-title">Reward shop <span className="cash" style={{ marginLeft: 'auto' }}>{formatCash(totals?.cash ?? 0)}</span></div>
      <div className="seg">
        <button className={`seg-btn hud ${shopTab === 'buy' ? 'on' : ''}`} onClick={() => setShopTab('buy')}>{partner ? `${partner.name}'s shop` : 'Shop'}</button>
        <button className={`seg-btn hud ${shopTab === 'mine' ? 'on' : ''}`} onClick={() => setShopTab('mine')}>My shop</button>
      </div>
      <div className="shop-grid">
        {(shopTab === 'buy' ? theirShop : myShop).map((i) => (
          <div key={i.id} className="shop-item card">
            <div className="shop-ico"><Icon name={i.icon} size={26} /></div>
            <div className="hud" style={{ fontSize: 16, lineHeight: 1.1 }}>{i.title}</div>
            {i.description && <div className="dim" style={{ fontSize: 13, lineHeight: 1.25 }}>{i.description}</div>}
            <div className="grow" />
            {shopTab === 'buy' ? (
              <button className={`btn sm ${canAfford(world, uid, i.price) ? 'good' : 'ghost'}`} onClick={() => buy(i)}>{formatCash(i.price)}</button>
            ) : (
              <div className="row"><span className="cash grow">{formatCash(i.price)}</span>
                <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label="Remove" onClick={() => void confirmAsk({ title: `Remove “${i.title}” from your shop?`, ok: 'Remove' }).then((ok) => { if (ok) void s.run(() => backend.deleteShopItem(i.id)); })}><Icon name="trash" size={15} /></button></div>
            )}
          </div>
        ))}
        {shopTab === 'mine' && (
          <button className="shop-item card add" onClick={() => setAdding(true)}><Icon name="plus" size={28} /><span className="hud">Stock a reward</span></button>
        )}
        {shopTab === 'buy' && theirShop.length === 0 && <div className="dim hud" style={{ gridColumn: '1/-1', padding: 12 }}>{partner?.name ?? 'Your partner'} hasn't stocked their shop yet.</div>}
      </div>

      {(myVouchers.length > 0 || owed.length > 0 || myGifts.length > 0 || owedGifts.length > 0) && <div className="section-title">Vouchers</div>}
      <div className="col">
        {myGifts.map((g) => (
          <div key={g.id} className="voucher gift card">
            <Icon name="gift" size={24} color="var(--gold)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{g.text}</div><div className="dim" style={{ fontSize: 13 }}>Gift from {partner?.name ?? 'your partner'} for an achievement</div></div>
            <button className="btn sm primary" onClick={() => cashInGift(g.id, g.text, g.giver)}>Cash in</button>
          </div>
        ))}
        {owedGifts.map((g) => (
          <div key={g.id} className="voucher gift card owed">
            <Icon name="gift" size={24} color="var(--pink)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{g.text}</div><div className="dim" style={{ fontSize: 13 }}>{partner?.name ?? 'Your partner'} earned this gift. You owe it</div></div>
          </div>
        ))}
        {myVouchers.map((p) => (
          <div key={p.id} className="voucher card">
            <Icon name="ticket" size={24} color="var(--gold)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{p.title}</div><div className="dim" style={{ fontSize: 13 }}>Yours to cash in anytime</div></div>
            <button className="btn sm primary" onClick={() => redeem(p.id, p.title, p.seller)}>Cash in</button>
          </div>
        ))}
        {owed.map((p) => (
          <div key={p.id} className="voucher card owed">
            <Icon name="hand" size={24} color="var(--pink)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{p.title}</div><div className="dim" style={{ fontSize: 13 }}>You owe {partner?.name ?? 'your partner'} this one</div></div>
          </div>
        ))}
      </div>

      <div className="section-title">Memories <span className="mute">· {memories.length}</span></div>
      {memories.length === 0 ? <div className="card dim hud center" style={{ padding: 24 }}>Proof photos from completed missions will collect here.</div> : (
        <div className="memories">
          {memories.map((m) => (
            <button key={m.id} className="memory" onClick={() => setLightbox(m.id)} style={{ ['--c' as string]: CAT[m.category].color }}>
              <Photo path={m.proof_path!} />
              <span className="memory-cap"><span className="hud">{m.title}</span><span className="mute">{new Date(m.completed_at ?? m.updated_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</span></span>
            </button>
          ))}
        </div>
      )}

      <div className="section-title">Settings</div>
      <div className="col settings">
        <div className="toggle-row">
          <Icon name="bell" />
          <div className="grow"><div style={{ fontWeight: 600 }}>Push notifications</div><div className="dim" style={{ fontSize: 13 }}>{pushText(push)}</div></div>
          {push === 'off' && <button className="btn sm primary" onClick={async () => setPush(await enablePush(backend))}>Enable</button>}
          {push === 'on' && <span className="toggle on" />}
        </div>
        <div className="toggle-row" onClick={() => s.run(() => backend.updateProfile({ share_location: !me.share_location, ...(me.share_location ? { lat: null, lng: null } : {}) }))}>
          <Icon name="pin" />
          <div className="grow"><div style={{ fontWeight: 600 }}>Share my location</div><div className="dim" style={{ fontSize: 13 }}>{partner?.name ?? 'Your partner'} sees your blip while your app is open</div></div>
          <span className={`toggle ${me.share_location ? 'on' : ''}`} />
        </div>
        <div className="toggle-row" onClick={() => { setMuted(!muted); setMute(!muted); if (muted) sfx.cash(); }}>
          <Icon name={muted ? 'mute' : 'sound'} />
          <div className="grow"><div style={{ fontWeight: 600 }}>Sound effects</div></div>
          <span className={`toggle ${!muted ? 'on' : ''}`} />
        </div>
        <div className="lang-row">
          <div className="toggle-row">
            <Icon name="lang" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.settings.language}</div><div className="dim" style={{ fontSize: 13 }}>{t.settings.languageHint}</div></div>
          </div>
          <LanguagePicker onPick={(code) => { void setLang(code); void s.run(() => backend.updateProfile({ locale: code })); }} />
        </div>
        <CrewSettings />
        {backend.mode === 'demo' && (
          <button className="btn ghost block" onClick={() => backend.switchPlayer?.()}><Icon name="users" size={18} /> Demo: play as {partner?.name}</button>
        )}
        <button className="btn bad block" onClick={() => void confirmAsk(backend.mode === 'demo' ? { title: 'Reset the demo?', ok: 'Reset' } : { title: 'Sign out?', body: 'Your missions and money stay saved.', ok: 'Sign out' }).then((ok) => { if (ok) void backend.signOut(); })}>
          <Icon name="logout" size={18} /> {backend.mode === 'demo' ? 'Reset demo' : 'Sign out'}
        </button>
        <div className="mute hud center" style={{ fontSize: 11, marginTop: 8 }}>VICE VERSA · {backend.mode === 'demo' ? 'Demo mode (this device only)' : 'Live'} · version {__BUILD__}</div>
      </div>

      {adding && <AddItem onClose={() => setAdding(false)} />}
      {editing && <EditProfile onClose={() => setEditing(false)} />}
      {lightbox && (() => {
        const m = world.missions.find((x) => x.id === lightbox)!;
        const who = recipientsOf(m, playerIds(world)).map((id) => world.profiles.find((p) => p.id === id)?.name).join(' & ');
        return (
          <div className="lightbox" onClick={() => setLightbox(null)}>
            <Photo path={m.proof_path!} />
            <div className="lightbox-cap"><div className="display" style={{ fontSize: 26 }}>{m.title}</div><div className="hud dim">{who} · {new Date(m.completed_at ?? '').toLocaleDateString()}</div>{m.proof_note && <div>“{m.proof_note}”</div>}</div>
          </div>
        );
      })()}
    </div>
  );
}

function pushText(p: PushState): string {
  switch (p) {
    case 'on': return 'On: you’ll hear about new missions';
    case 'off': return 'Get alerted when a mission lands';
    case 'blocked': return 'Blocked: allow notifications in iPhone Settings';
    case 'needs-install': return isIos() && !isStandalone() ? 'Add to Home Screen first (Share → Add to Home Screen)' : 'Not available';
    case 'no-key': return backendMode() === 'demo' ? 'Not available in demo mode' : 'Server push key missing (see setup guide)';
    default: return 'Not supported on this browser';
  }
}
const backendMode = () => backend.mode;

function CrewSettings() {
  const s = useStore();
  const crew = s.world!.crew;
  const [name, setName] = useState(crew.name);
  const [date, setDate] = useState(crew.started_on ?? '');
  const dirty = name !== crew.name || date !== (crew.started_on ?? '');
  return (
    <div className="card col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8 }}>
        <div className="field grow"><label>Crew name</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field grow"><label>Together since</label><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      {dirty && <button className="btn sm primary" onClick={() => s.run(() => backend.updateCrew({ name: name.trim() || 'Our City', started_on: date || null }), 'Saved')}>Save</button>}
    </div>
  );
}

function AddItem({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState(500);
  const [icon, setIcon] = useState('gift');
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>Stock a reward</div>
        <p className="dim" style={{ marginTop: 4 }}>Something you'll do for your partner when they buy it with mission cash.</p>
        <div className="col">
          <div className="field"><label>Reward</label><input className="input" maxLength={50} placeholder="e.g. Foot massage" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>Details</label><input className="input" maxLength={100} placeholder="e.g. 15 minutes, with the nice lotion" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
          <div className="field"><label>Price</label>
            <div className="chips">{[300, 500, 1000, 2000, 5000].map((p) => <button key={p} className={`chip ${price === p ? 'on' : ''}`} onClick={() => setPrice(p)}>{formatCash(p)}</button>)}</div>
            <input className="input" type="number" inputMode="numeric" min={0} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value)))} />
          </div>
          <div className="field"><label>Icon</label>
            <div className="chips">{SHOP_ICONS.map((i) => <button key={i} className={`chip ${icon === i ? 'on' : ''}`} onClick={() => setIcon(i)} aria-label={i}><Icon name={i} size={18} /></button>)}</div>
          </div>
          <button className="btn primary block" disabled={!title.trim()} onClick={async () => { await s.run(() => backend.addShopItem({ title: title.trim(), description: desc.trim(), price, icon }), 'Reward stocked'); onClose(); }}>Add to my shop</button>
        </div>
      </div>
    </Sheet>
  );
}

function EditProfile({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const me = s.me!;
  const [name, setName] = useState(me.name);
  const [title, setTitle] = useState(me.title);
  const [color, setColor] = useState(me.color);
  const [avatar, setAvatar] = useState<string | null>(me.avatar_path);
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>Character</div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="row"><Avatar p={{ name, color, avatar_path: avatar }} size={64} />
            <div className="grow"><PhotoInput value={null} onChange={(p) => p && setAvatar(p)} label="New profile photo" maxDim={512} /></div></div>
          <div className="field"><label>Name</label><input className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>Title</label><input className="input" maxLength={30} placeholder="e.g. The Getaway Driver" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>Blip colour</label>
            <div className="chips">{COLORS.map((c) => <button key={c} className={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}</div>
          </div>
          <button className="btn primary block" disabled={!name.trim()} onClick={async () => { await s.run(() => backend.updateProfile({ name: name.trim(), title: title.trim(), color, avatar_path: avatar }), 'Profile saved'); onClose(); }}>Save</button>
        </div>
      </div>
    </Sheet>
  );
}
