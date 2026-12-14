// ADMIN ONLY. Server-side actions the panel cannot do with RLS alone (they need GitHub, email or the service role).
// Body: { action, ...params }
//   domain_status  {order_id}                → checks GitHub Pages / DNS / HTTPS for a custom domain
//   ship           {order_id, tracking}      → marks as shipped and emails the tracking number
//   unpublish      {order_id}                → removes the card from GitHub Pages
//   revoke_token   {order_id}                → disables the private edit link
//   export_customer{customer_id}             → JSON with all personal data (UK GDPR access request)
//   delete_customer{customer_id}             → unpublishes, deletes images and every row of the customer (erasure)
//   purge                                    → runs the retention policy + removes orphan images
import { handle, json, db, getSettings, requireAdmin, HttpError, audit, dnsRecords } from '../_shared/util.ts';
import { domainStatus, listFolder, commitFiles, deleteRepo } from '../_shared/github.ts';
import { sendEmail, layout, tr } from '../_shared/email.ts';

async function removeFolder(c: ReturnType<typeof db>, prefix: string) {
  const { data } = await c.storage.from('order-assets').list(prefix, { limit: 1000 });
  for (const f of data || []) {
    if (f.id === null) await removeFolder(c, `${prefix}/${f.name}`); // sub-folder
    else await c.storage.from('order-assets').remove([`${prefix}/${f.name}`]);
  }
}

Deno.serve(handle(async (req) => {
  const user = await requireAdmin(req);
  const actor = { id: user.id, email: user.email };
  const b = await req.json();
  const c = db(), S = await getSettings(c), G = S.github || {};
  const order = async (id: string) => {
    const { data } = await c.from('orders').select('*, customers(name)').eq('id', id).single();
    if (!data) throw new HttpError(404, 'Order not found'); return data;
  };
  const unpublish = async (o: any) => {
    if (o.domain_type === 'custom' && o.domain_repo) await deleteRepo(G.owner, o.domain_repo);
    else if (o.slug && G.cards_repo) {
      const files = await listFolder(G.owner, G.cards_repo, G.branch || 'main', o.slug);
      if (files.length) await commitFiles(G.owner, G.cards_repo, G.branch || 'main', [], `Unpublish ${o.slug}`, files);
    }
  };

  switch (b.action) {
    case 'domain_status': {
      const o = await order(b.order_id);
      if (o.domain_type !== 'custom' || !o.domain_repo) throw new HttpError(400, 'No custom domain published yet');
      const st = await domainStatus(G.owner, o.domain_repo);
      await c.from('orders').update({ domain_status: st.status }).eq('id', o.id);
      return json({ ...st, records: dnsRecords(o.custom_domain, G.pages_host || `${G.owner.toLowerCase()}.github.io`) });
    }
    case 'ship': {
      const o = await order(b.order_id);
      const tracking = String(b.tracking || '').trim().slice(0, 80);
      if (!tracking) throw new HttpError(400, 'Tracking number required');
      await c.from('orders').update({ shipping_status: 'shipped', tracking_number: tracking, shipped_at: new Date().toISOString() }).eq('id', o.id);
      const t = tr(o.lang);
      await sendEmail(o.contact_email, t.shipSubject, layout(t.ship(o.customers?.name || '', tracking)));
      await audit(c, 'ship', 'orders', o.id, { tracking }, actor);
      return json({ ok: true });
    }
    case 'unpublish': {
      const o = await order(b.order_id);
      await unpublish(o);
      await c.from('orders').update({ published_url: null, status: o.status === 'published' ? 'in_review' : o.status }).eq('id', o.id);
      await audit(c, 'unpublish', 'orders', o.id, { slug: o.slug }, actor);
      return json({ ok: true });
    }
    case 'revoke_token': {
      await c.from('orders').update({ edit_token_revoked: true }).eq('id', b.order_id);
      await audit(c, 'revoke_token', 'orders', b.order_id, null, actor);
      return json({ ok: true });
    }
    case 'export_customer': {
      const { data: cust } = await c.from('customers').select('*, orders(*, order_items(*), changes(id, status, is_free, amount, created_at, client_notes))').eq('id', b.customer_id).single();
      if (!cust) throw new HttpError(404, 'Customer not found');
      await audit(c, 'export', 'customers', b.customer_id, null, actor);
      return json({ exported_at: new Date().toISOString(), controller: 'Klicks Creatives UK', customer: cust });
    }
    case 'delete_customer': {
      const { data: orders } = await c.from('orders').select('*').eq('customer_id', b.customer_id);
      for (const o of orders || []) { await unpublish(o); await removeFolder(c, o.id); }
      const { error } = await c.from('customers').delete().eq('id', b.customer_id);
      if (error) throw error;
      await audit(c, 'erase_customer', 'customers', b.customer_id, { orders: (orders || []).length }, actor);
      return json({ ok: true, orders: (orders || []).length });
    }
    case 'purge': {
      const { data: res, error } = await c.rpc('purge_expired_data');
      if (error) throw error;
      const { data: folders } = await c.storage.from('order-assets').list('', { limit: 1000 });
      const ids = (folders || []).map((f) => f.name);
      const { data: alive } = ids.length ? await c.from('orders').select('id').in('id', ids) : { data: [] };
      const aliveSet = new Set((alive || []).map((o: any) => o.id));
      let removed = 0;
      for (const id of ids) if (!aliveSet.has(id)) { await removeFolder(c, id); removed++; }
      await audit(c, 'purge', 'system', null, { ...res, image_folders: removed }, actor);
      return json({ ...res, image_folders: removed });
    }
    default: throw new HttpError(400, 'Unknown action');
  }
}));
