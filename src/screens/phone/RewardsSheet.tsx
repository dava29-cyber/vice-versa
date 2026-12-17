// Rewards, opened from the Phone: the partner's shop and mine, the vouchers and gifts to cash in, and what I owe.
// Moved here unchanged from the Phone screen; stocking a reward is a view inside this sheet, not a second sheet.
import { ShareToChat } from '../../components/ShareToChat';
import { useState } from 'react';
import { useBusy } from '../../lib/useBusy';
import { useStore } from '../../store';
import { backend } from '../../backend';
import { Icon, SHOP_ICONS } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { GameCash } from '../../components/ui';
import { confirmAsk } from '../../components/Confirm';
import { canAfford } from '../../game/stats';
import { formatCash } from '../../game/progression';
import { giftState } from '../../game/gifts';
import { sfx } from '../../lib/sound';
import type { ShopItem } from '../../game/types';
import { fill, pushText, useT } from '../../i18n';

export function RewardsSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const [shopTab, setShopTab] = useState<'buy' | 'mine'>('buy');
  const [adding, setAdding] = useState(false);
  // one tap, one purchase; the partner hears about it only once the server agreed
  const [, guard] = useBusy();
  if (!world || !me) return null;
  const uid = session?.userId ?? '';
  const theirShop = world.shop.filter((i) => i.owner !== uid);
  const myShop = world.shop.filter((i) => i.owner === uid);
  const myVouchers = world.purchases.filter((p) => p.buyer === uid && p.status === 'owned');
  const owed = world.purchases.filter((p) => p.seller === uid && p.status === 'owned');
  const myGifts = world.gifts.filter((g) => g.recipient === uid && giftState(g, world) === 'unlocked');
  const owedGifts = world.gifts.filter((g) => g.giver === uid && giftState(g, world) === 'unlocked');
  const partnerName = partner?.name ?? t.common.partner;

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

  if (adding) return <Sheet onClose={onClose}><AddItem onDone={() => setAdding(false)} /></Sheet>;

  const anyVouchers = myVouchers.length > 0 || owed.length > 0 || myGifts.length > 0 || owedGifts.length > 0;
  return (
    <Sheet onClose={onClose} tall>
      <div className="sheet-body rewards-sheet">
        <div className="sheet-title-row">
          <h2 className="display sheet-title">{t.phone.rewards}</h2>
          <GameCash n={totals?.cash ?? 0} className="rewards-cash" />
        </div>

        {anyVouchers && <div className="group-label hud">{t.phone.vouchers}</div>}
        <div className="col vouchers">
          {myGifts.map((g) => (
            <div key={g.id} className="voucher gift">
              <Icon name="gift" size={22} color="var(--game-cash)" />
              <div className="grow"><div className="voucher-title">{g.text}</div><div className="voucher-sub">{fill(t.phone.giftFrom, { name: partnerName })}</div></div>
              <ShareToChat type="gift" id={g.id} title={g.text} className="icon-only" />
              <button className="btn sm primary" onClick={() => cashInGift(g.id, g.text, g.giver)}>{t.phone.cashIn}</button>
            </div>
          ))}
          {myVouchers.map((p) => (
            <div key={p.id} className="voucher">
              <Icon name="ticket" size={22} color="var(--game-cash)" />
              <div className="grow"><div className="voucher-title">{p.title}</div><div className="voucher-sub">{t.phone.yoursAnytime}</div></div>
              <button className="btn sm primary" onClick={() => redeem(p.id, p.title, p.seller)}>{t.phone.cashIn}</button>
            </div>
          ))}
          {owedGifts.map((g) => (
            <div key={g.id} className="voucher gift owed">
              <Icon name="gift" size={22} color="var(--accent)" />
              <div className="grow"><div className="voucher-title">{g.text}</div><div className="voucher-sub">{fill(t.phone.earnedGift, { name: partnerName })}</div></div>
              <ShareToChat type="gift" id={g.id} title={g.text} className="icon-only" />
            </div>
          ))}
          {owed.map((p) => (
            <div key={p.id} className="voucher owed">
              <Icon name="hand" size={22} color="var(--accent)" />
              <div className="grow"><div className="voucher-title">{p.title}</div><div className="voucher-sub">{fill(t.phone.youOwe, { name: partnerName })}</div></div>
            </div>
          ))}
        </div>

        <div className="group-label hud">{t.phone.shop}</div>
        <div className="seg">
          <button className={`seg-btn hud ${shopTab === 'buy' ? 'on' : ''}`} onClick={() => setShopTab('buy')}>{partner ? fill(t.phone.theirShop, { name: partner.name }) : t.phone.shopWord}</button>
          <button className={`seg-btn hud ${shopTab === 'mine' ? 'on' : ''}`} onClick={() => setShopTab('mine')}>{t.phone.myShop}</button>
        </div>
        <div className="shop-grid">
          {(shopTab === 'buy' ? theirShop : myShop).map((i) => (
            <div key={i.id} className="shop-item">
              <div className="shop-ico"><Icon name={i.icon} size={24} /></div>
              <div className="shop-title">{i.title}</div>
              {i.description && <div className="shop-desc">{i.description}</div>}
              <div className="grow" />
              {shopTab === 'buy' ? (
                <button className={`btn sm block ${canAfford(world, uid, i.price) ? 'good' : 'ghost'}`} onClick={() => buy(i)}><GameCash n={i.price} /></button>
              ) : (
                <div className="row"><GameCash n={i.price} className="grow" />
                  <button className="icon-btn sm" aria-label={t.phone.remove} onClick={() => void confirmAsk({ title: fill(t.phone.removeFromShop, { title: i.title }), ok: t.phone.remove }).then((ok) => { if (ok) void s.run(() => backend.deleteShopItem(i.id)); })}><Icon name="trash" size={15} /></button></div>
              )}
            </div>
          ))}
          {shopTab === 'mine' && (
            <button className="shop-item add" onClick={() => setAdding(true)}><Icon name="plus" size={26} /><span className="hud">{t.phone.stock}</span></button>
          )}
          {shopTab === 'buy' && theirShop.length === 0 && <div className="dim shop-empty">{fill(t.phone.notStocked, { name: partnerName })}</div>}
        </div>
      </div>
    </Sheet>
  );
}

function AddItem({ onDone }: { onDone: () => void }) {
  const t = useT();
  const s = useStore();
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState(500);
  const [icon, setIcon] = useState('gift');
  return (
    <div className="sheet-body rewards-sheet add-item">
      <button className="btn ghost sm sheet-back" onClick={onDone}><Icon name="back" size={16} /> {t.phone.rewards}</button>
      <h2 className="display sheet-title">{t.phone.stock}</h2>
      <p className="dim" style={{ marginTop: 4 }}>{t.phone.stockHint}</p>
      <div className="col">
        <div className="field"><label>{t.phone.reward}</label><input className="input" maxLength={50} placeholder={t.phone.rewardPh} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field"><label>{t.phone.details}</label><input className="input" maxLength={100} placeholder={t.phone.detailsPh} value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        <div className="field"><label>{t.phone.price}</label>
          <div className="chips">{[300, 500, 1000, 2000, 5000].map((p) => <button key={p} className={`chip ${price === p ? 'on' : ''}`} onClick={() => setPrice(p)}><GameCash n={p} /></button>)}</div>
          <input className="input" type="number" inputMode="numeric" min={0} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value)))} />
        </div>
        <div className="field"><label>{t.phone.icon}</label>
          <div className="chips">{SHOP_ICONS.map((i) => <button key={i} className={`chip ${icon === i ? 'on' : ''}`} onClick={() => setIcon(i)} aria-label={i}><Icon name={i} size={18} /></button>)}</div>
        </div>
        <button className="btn primary block" disabled={!title.trim()} onClick={async () => { await s.run(() => backend.addShopItem({ title: title.trim(), description: desc.trim(), price, icon }), t.phone.stocked); onDone(); }}>{t.phone.addToShop}</button>
      </div>
    </div>
  );
}
