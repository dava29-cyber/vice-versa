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
import { PrivacySheet } from './PrivacySheet';
import { DecideCard, DecisionCenter } from './DecisionCenter';
import { setThemePref, THEME_PREFS, useTheme } from '../lib/theme';
import { levelOf } from '../game/privacy';
import { RELATIONSHIP_MODES } from '../game/types';
import { fill, pushText, setLang, tr, useT } from '../i18n';
import { fmtDate, fmtNum, fmtShortDay } from '../i18n/format';

const COLORS = ['#ff7eb6', '#ffa26b', '#ffd47a', '#6ff2b2', '#6fe3e8', '#5ec8ff', '#b99bff', '#ffffff'];

export function PhoneScreen() {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const [shopTab, setShopTab] = useState<'buy' | 'mine'>('buy');
  const [adding, setAdding] = useState(false);
  const { pref: themePref, theme } = useTheme();
  const [privacy, setPrivacy] = useState(() => new URLSearchParams(location.search).has('privacy'));
  const [decide, setDecide] = useState(() => new URLSearchParams(location.search).has('decide'));
  const [editing, setEditing] = useState(false);
  const [push, setPush] = useState<PushState>('off');
  const [muted, setMute] = useState(isMuted());
  const [lightbox, setLightbox] = useState<string | null>(null);
  const uid = session?.userId ?? '';
  const news = useMemo(() => (world ? arcadeNews(world.games, uid, partner?.name ?? t.common.partner) : null), [world, uid, partner]);
  const arcadeLine = news?.text ?? t.phone.arcadeLine;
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
    if (!(await confirmAsk({ title: fill(t.phone.cashInTitle, { title: text }), body: t.phone.headsUp, ok: t.phone.cashIn, tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.redeemGift(id); return true; }, t.phone.giftCashed);
    if (ok) s.notify(giver, (d) => pushText(d.push.giftCashedIn, { name: me.name, text }));
  });

  const buy = (item: ShopItem) => guard(async () => {
    if (!canAfford(world, uid, item.price)) { s.toast(fill(t.phone.notEnough, { amt: formatCash(item.price) }), 'bad'); return; }
    if (!(await confirmAsk({ title: fill(t.phone.buyTitle, { title: item.title }), body: fill(t.phone.buyBody, { amt: formatCash(item.price) }), ok: t.phone.buy, tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.buyItem(item.id); return true; }, t.phone.purchased);
    if (!ok) return;
    sfx.cash();
    s.notify(item.owner, (d) => pushText(d.push.rewardBought, { name: me.name, title: item.title }));
  });
  const redeem = (id: string, title: string, seller: string) => guard(async () => {
    if (!(await confirmAsk({ title: fill(t.phone.cashInTitle, { title }), body: t.phone.headsUp, ok: t.phone.cashIn, tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.redeem(id); return true; }, t.phone.voucherCashed);
    if (ok) s.notify(seller, (d) => pushText(d.push.voucherCashedIn, { name: me.name, title }));
  });

  return (
    <div className="screen phone-screen">
      <div className="phone-status hud">
        <span>{world.crew.name}</span>
        {days != null && <span className="sunset-text">{fill(t.phone.dayTogether, { n: fmtNum(days) })}</span>}
      </div>

      <div className="card profile-card rise">
        <Avatar p={me} size={72} level={totals?.level.level} />
        <div className="grow">
          <div className="display" style={{ fontSize: 30 }}>{me.name}</div>
          <div className="hud dim">{me.title || t.phone.noTitle}</div>
          {partner ? (
            <div className="row hud" style={{ gap: 6, marginTop: 6, fontSize: 14 }}><Avatar p={partner} size={22} /> {fill(t.phone.crewWith, { name: partner.name })}</div>
          ) : (
            <div className="invite">
              <div className="hud dim" style={{ fontSize: 12 }}>{t.phone.inviteHint}</div>
              <button className="display invite-code" onClick={() => { void navigator.clipboard?.writeText(world.crew.invite_code); s.toast(t.phone.codeCopied); }}>{world.crew.invite_code} <Icon name="copy" size={18} /></button>
            </div>
          )}
        </div>
        <button className="icon-btn" onClick={() => setEditing(true)} aria-label={t.phone.editProfile}><Icon name="edit" size={18} /></button>
      </div>

      <NextUp />

      <button className="card safehouse-card rise" onClick={() => s.openSafehouse(true)} aria-label={t.phone.openSafehouse}>
        <RoomPreview world={world} />
        <div className="safehouse-card-text">
          <div className="display" style={{ fontSize: 24 }}>{t.map.safehouse}</div>
          <div className="dim" style={{ fontSize: 14 }}>{t.phone.safehouseLine}</div>
        </div>
        <Icon name="chevron" />
      </button>

      <button className="card safehouse-card arcade-card-btn rise" onClick={() => s.openArcade({ view: 'hub' })} aria-label={t.phone.openArcade}>
        <ArcadeBadge />
        <div className="safehouse-card-text">
          <div className="display" style={{ fontSize: 24 }}>{t.phone.arcade}</div>
          <div className="dim" style={{ fontSize: 14 }}>{arcadeLine}</div>
        </div>
        <Icon name="chevron" />
      </button>

      <DecideCard onOpen={() => setDecide(true)} />
      {decide && <DecisionCenter onClose={() => setDecide(false)} />}

      <div className="section-title">{t.phone.myPlaces}</div>
      <div className="col places">
        {world.places.length === 0 && <div className="dim" style={{ fontSize: 14 }}>{t.phone.placesEmpty}</div>}
        {world.places.map((pl) => {
          const owner = world.profiles.find((p) => p.id === pl.user_id);
          const mine = pl.user_id === uid;
          return (
            <div key={pl.id} className="place-row card" style={{ ['--c' as string]: owner?.color ?? '#fff' }}>
              <span className="place-ico"><Icon name={placeIcon(pl.kind)} size={18} /></span>
              <div className="grow" style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }} className="ellipsis">{pl.name}</div>
                <div className="dim ellipsis" style={{ fontSize: 13 }}>{mine ? t.common.you : owner?.name}{pl.address && pl.address !== pl.name ? ` · ${pl.address}` : ''}</div>
              </div>
              {mine && <>
                <button className="icon-btn sm" aria-label={t.map.editPlace} onClick={() => s.editPlace({ ...pl })}><Icon name="edit" size={15} /></button>
                <button className="icon-btn sm" aria-label={t.phone.deletePlace} onClick={() => void confirmAsk({ title: fill(t.phone.removeTitle, { title: pl.name }), body: t.phone.placeOffMap, ok: t.phone.remove }).then((ok) => { if (ok) void s.run(() => backend.deletePlace(pl.id)); })}><Icon name="trash" size={15} /></button>
              </>}
            </div>
          );
        })}
        <button className="btn ghost block" onClick={() => void s.startAddPlace()}><Icon name="plus" size={18} /> {t.phone.addPlace}</button>
      </div>

      <div className="section-title">{t.phone.shop} <span className="cash" style={{ marginLeft: 'auto' }}>{formatCash(totals?.cash ?? 0)}</span></div>
      <div className="seg">
        <button className={`seg-btn hud ${shopTab === 'buy' ? 'on' : ''}`} onClick={() => setShopTab('buy')}>{partner ? fill(t.phone.theirShop, { name: partner.name }) : t.phone.shopWord}</button>
        <button className={`seg-btn hud ${shopTab === 'mine' ? 'on' : ''}`} onClick={() => setShopTab('mine')}>{t.phone.myShop}</button>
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
                <button className="icon-btn" style={{ width: 34, height: 34 }} aria-label={t.phone.remove} onClick={() => void confirmAsk({ title: fill(t.phone.removeFromShop, { title: i.title }), ok: t.phone.remove }).then((ok) => { if (ok) void s.run(() => backend.deleteShopItem(i.id)); })}><Icon name="trash" size={15} /></button></div>
            )}
          </div>
        ))}
        {shopTab === 'mine' && (
          <button className="shop-item card add" onClick={() => setAdding(true)}><Icon name="plus" size={28} /><span className="hud">{t.phone.stock}</span></button>
        )}
        {shopTab === 'buy' && theirShop.length === 0 && <div className="dim hud" style={{ gridColumn: '1/-1', padding: 12 }}>{fill(t.phone.notStocked, { name: partner?.name ?? t.common.partner })}</div>}
      </div>

      {(myVouchers.length > 0 || owed.length > 0 || myGifts.length > 0 || owedGifts.length > 0) && <div className="section-title">{t.phone.vouchers}</div>}
      <div className="col">
        {myGifts.map((g) => (
          <div key={g.id} className="voucher gift card">
            <Icon name="gift" size={24} color="var(--gold)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{g.text}</div><div className="dim" style={{ fontSize: 13 }}>{fill(t.phone.giftFrom, { name: partner?.name ?? t.common.partner })}</div></div>
            <button className="btn sm primary" onClick={() => cashInGift(g.id, g.text, g.giver)}>{t.phone.cashIn}</button>
          </div>
        ))}
        {owedGifts.map((g) => (
          <div key={g.id} className="voucher gift card owed">
            <Icon name="gift" size={24} color="var(--pink)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{g.text}</div><div className="dim" style={{ fontSize: 13 }}>{fill(t.phone.earnedGift, { name: partner?.name ?? t.common.partner })}</div></div>
          </div>
        ))}
        {myVouchers.map((p) => (
          <div key={p.id} className="voucher card">
            <Icon name="ticket" size={24} color="var(--gold)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{p.title}</div><div className="dim" style={{ fontSize: 13 }}>{t.phone.yoursAnytime}</div></div>
            <button className="btn sm primary" onClick={() => redeem(p.id, p.title, p.seller)}>{t.phone.cashIn}</button>
          </div>
        ))}
        {owed.map((p) => (
          <div key={p.id} className="voucher card owed">
            <Icon name="hand" size={24} color="var(--pink)" />
            <div className="grow"><div className="hud" style={{ fontSize: 16 }}>{p.title}</div><div className="dim" style={{ fontSize: 13 }}>{fill(t.phone.youOwe, { name: partner?.name ?? t.common.partner })}</div></div>
          </div>
        ))}
      </div>

      <div className="section-title">{t.phone.memories} <span className="mute">· {memories.length}</span></div>
      {memories.length === 0 ? <div className="card dim hud center" style={{ padding: 24 }}>{t.phone.memoriesEmpty}</div> : (
        <div className="memories">
          {memories.map((m) => (
            <button key={m.id} className="memory" onClick={() => setLightbox(m.id)} style={{ ['--c' as string]: CAT[m.category].color }}>
              <Photo path={m.proof_path!} />
              <span className="memory-cap"><span className="hud">{m.title}</span><span className="mute">{fmtShortDay(m.completed_at ?? m.updated_at)}</span></span>
            </button>
          ))}
        </div>
      )}

      <div className="section-title">{t.settings.title}</div>
      <div className="col settings">
        <div className="toggle-row">
          <Icon name="bell" />
          <div className="grow"><div style={{ fontWeight: 600 }}>{t.phone.push}</div><div className="dim" style={{ fontSize: 13 }}>{pushStateText(push)}</div></div>
          {push === 'off' && <button className="btn sm primary" onClick={async () => setPush(await enablePush(backend))}>{t.phone.enable}</button>}
          {push === 'on' && <span className="toggle on" />}
        </div>
        <button className="toggle-row privacy-row" onClick={() => setPrivacy(true)}>
          <Icon name="shield" />
          <div className="grow"><div style={{ fontWeight: 600 }}>{t.privacy.title}</div><div className="dim" style={{ fontSize: 13 }}>{fill(t.privacy.rowHint, { level: t.privacy.levels[levelOf(me)] })}</div></div>
          <Icon name="chevron" />
        </button>
        <div className="toggle-row" onClick={() => { setMuted(!muted); setMute(!muted); if (muted) sfx.cash(); }}>
          <Icon name={muted ? 'mute' : 'sound'} />
          <div className="grow"><div style={{ fontWeight: 600 }}>{t.phone.sound}</div></div>
          <span className={`toggle ${!muted ? 'on' : ''}`} />
        </div>
        <div className="lang-row">
          <div className="toggle-row">
            <Icon name="lang" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.settings.language}</div><div className="dim" style={{ fontSize: 13 }}>{t.settings.languageHint}</div></div>
          </div>
          <LanguagePicker onPick={(code) => { void setLang(code); void s.run(() => backend.updateProfile({ locale: code })); }} />
        </div>
        <div className="lang-row">
          <div className="toggle-row">
            <Icon name={theme === 'light' ? 'sun' : 'moon'} />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.settings.appearance}</div><div className="dim" style={{ fontSize: 13 }}>{t.settings.appearanceHint}</div></div>
          </div>
          <div className="chips" role="radiogroup" aria-label={t.settings.appearance}>
            {THEME_PREFS.map((p) => (
              <button key={p} role="radio" aria-checked={themePref === p} className={`chip ${themePref === p ? 'on' : ''}`} onClick={() => setThemePref(p)}>
                <Icon name={p === 'dark' ? 'moon' : p === 'light' ? 'sun' : 'phone'} size={16} /> {t.settings.themes[p]}
              </button>
            ))}
          </div>
        </div>
        <CrewSettings />
        {backend.mode === 'demo' && (
          <button className="btn ghost block" onClick={() => backend.switchPlayer?.()}><Icon name="users" size={18} /> {fill(t.phone.demoPlayAs, { name: partner?.name ?? t.common.partner })}</button>
        )}
        <button className="btn bad block" onClick={() => void confirmAsk(backend.mode === 'demo' ? { title: t.phone.resetTitle, ok: t.phone.reset } : { title: t.phone.signOutTitle, body: t.phone.signOutBody, ok: t.phone.signOut }).then((ok) => { if (ok) void backend.signOut(); })}>
          <Icon name="logout" size={18} /> {backend.mode === 'demo' ? t.phone.resetDemo : t.phone.signOut}
        </button>
        <div className="mute hud center" style={{ fontSize: 11, marginTop: 8 }}>VICE VERSA · {backend.mode === 'demo' ? t.phone.footerDemo : t.phone.footerLive} · {fill(t.phone.version, { v: __BUILD__ })}</div>
      </div>

      {adding && <AddItem onClose={() => setAdding(false)} />}
      {privacy && <PrivacySheet onClose={() => setPrivacy(false)} />}
      {editing && <EditProfile onClose={() => setEditing(false)} />}
      {lightbox && (() => {
        const m = world.missions.find((x) => x.id === lightbox)!;
        const who = recipientsOf(m, playerIds(world)).map((id) => world.profiles.find((p) => p.id === id)?.name).join(' & ');
        return (
          <div className="lightbox" onClick={() => setLightbox(null)}>
            <Photo path={m.proof_path!} />
            <div className="lightbox-cap"><div className="display" style={{ fontSize: 26 }}>{m.title}</div><div className="hud dim">{who} · {fmtDate(m.completed_at ?? m.updated_at, { year: 'numeric', month: 'numeric', day: 'numeric' })}</div>{m.proof_note && <div>“{m.proof_note}”</div>}</div>
          </div>
        );
      })()}
    </div>
  );
}

function pushStateText(p: PushState): string {
  const t = tr().phone;
  switch (p) {
    case 'on': return t.pushOn;
    case 'off': return t.pushOff;
    case 'blocked': return t.pushBlocked;
    case 'needs-install': return isIos() && !isStandalone() ? t.pushInstall : t.pushNA;
    case 'no-key': return backendMode() === 'demo' ? t.pushDemo : t.pushNoKey;
    default: return t.pushUnsupported;
  }
}
const backendMode = () => backend.mode;

function CrewSettings() {
  const t = useT();
  const s = useStore();
  const crew = s.world!.crew;
  const [name, setName] = useState(crew.name);
  const [date, setDate] = useState(crew.started_on ?? '');
  const dirty = name !== crew.name || date !== (crew.started_on ?? '');
  return (
    <div className="card col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="field grow" style={{ minWidth: 140 }}><label>{t.phone.crewName}</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field grow" style={{ minWidth: 140 }}><label>{t.phone.togetherSince}</label><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      {dirty && <button className="btn sm primary" onClick={() => s.run(() => backend.updateCrew({ name: name.trim() || t.phone.defaultCrew, started_on: date || null }), t.calendar.saved)}>{t.common.save}</button>}
      <div className="field">
        <label id="mode-label">{t.privacy.modeTitle}</label>
        <div className="chips" role="radiogroup" aria-labelledby="mode-label">
          {RELATIONSHIP_MODES.map((m) => (
            <button key={m} role="radio" aria-checked={crew.mode === m} className={`chip ${crew.mode === m ? 'on' : ''}`}
              onClick={() => { if (crew.mode !== m) void s.run(() => backend.updateCrew({ mode: m }), t.calendar.saved); }}>
              {t.privacy.modes[m]}
            </button>
          ))}
        </div>
        <div className="dim" style={{ fontSize: 13 }}>{t.privacy.modeHint}</div>
      </div>
    </div>
  );
}

function AddItem({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState(500);
  const [icon, setIcon] = useState('gift');
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>{t.phone.stock}</div>
        <p className="dim" style={{ marginTop: 4 }}>{t.phone.stockHint}</p>
        <div className="col">
          <div className="field"><label>{t.phone.reward}</label><input className="input" maxLength={50} placeholder={t.phone.rewardPh} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>{t.phone.details}</label><input className="input" maxLength={100} placeholder={t.phone.detailsPh} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
          <div className="field"><label>{t.phone.price}</label>
            <div className="chips">{[300, 500, 1000, 2000, 5000].map((p) => <button key={p} className={`chip ${price === p ? 'on' : ''}`} onClick={() => setPrice(p)}>{formatCash(p)}</button>)}</div>
            <input className="input" type="number" inputMode="numeric" min={0} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value)))} />
          </div>
          <div className="field"><label>{t.phone.icon}</label>
            <div className="chips">{SHOP_ICONS.map((i) => <button key={i} className={`chip ${icon === i ? 'on' : ''}`} onClick={() => setIcon(i)} aria-label={i}><Icon name={i} size={18} /></button>)}</div>
          </div>
          <button className="btn primary block" disabled={!title.trim()} onClick={async () => { await s.run(() => backend.addShopItem({ title: title.trim(), description: desc.trim(), price, icon }), t.phone.stocked); onClose(); }}>{t.phone.addToShop}</button>
        </div>
      </div>
    </Sheet>
  );
}

function EditProfile({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const [name, setName] = useState(me.name);
  const [title, setTitle] = useState(me.title);
  const [color, setColor] = useState(me.color);
  const [avatar, setAvatar] = useState<string | null>(me.avatar_path);
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>{t.phone.character}</div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="row"><Avatar p={{ name, color, avatar_path: avatar }} size={64} />
            <div className="grow"><PhotoInput value={null} onChange={(p) => p && setAvatar(p)} label={t.phone.newPhoto} maxDim={512} /></div></div>
          <div className="field"><label>{t.phone.name}</label><input className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>{t.phone.title}</label><input className="input" maxLength={30} placeholder={t.phone.titlePh} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>{t.phone.blip}</label>
            <div className="chips">{COLORS.map((c) => <button key={c} className={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}</div>
          </div>
          <button className="btn primary block" disabled={!name.trim()} onClick={async () => { await s.run(() => backend.updateProfile({ name: name.trim(), title: title.trim(), color, avatar_path: avatar }), t.phone.profileSaved); onClose(); }}>{t.common.save}</button>
        </div>
      </div>
    </Sheet>
  );
}
