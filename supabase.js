// supabase.js - KAIZEN Central Supabase Client
const SUPABASE_URL = 'https://vpcnbcgjtigqfecdxmbz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_ey_HaE5wPRKKW_eNLuz_vQ_OJLm1nBz';
window.SUPABASE_URL = SUPABASE_URL;
window.SUPABASE_ANON_KEY = SUPABASE_KEY;

const ADMIN_SESSION_KEY = 'kaizen_admin_session_token_v1';
const SAVAGE_ICONS_KEY = 'kaizen_savage_icons_v1';

function formatSupabaseError(err, fallback = 'Supabase operation failed') {
  if (!err) return fallback;
  const parts = [
    err.code ? `[${err.code}]` : '',
    err.message || (typeof err === 'string' ? err : ''),
    err.details ? `Details: ${err.details}` : '',
    err.hint ? `Hint: ${err.hint}` : ''
  ].filter(Boolean);
  return parts.join(' | ') || fallback;
}

function getSupabaseClient() {
  if (window.__kaizenSbClient) return window.__kaizenSbClient;
  if (!window.supabase || typeof window.supabase.createClient !== 'function') {
    throw new Error('Supabase SDK not loaded. Check CDN script in <head>.');
  }
  window.__kaizenSbClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  return window.__kaizenSbClient;
}

function normalizeLivePayload(live) {
  if (!live || typeof live !== 'object') {
    return { online: false, lat: null, lng: null, accuracy: null, updatedAt: new Date().toISOString() };
  }
  const lat = (typeof live.lat === 'number' && Number.isFinite(live.lat)) ? live.lat : null;
  const lng = (typeof live.lng === 'number' && Number.isFinite(live.lng)) ? live.lng : null;
  const accuracy = (typeof live.accuracy === 'number' && Number.isFinite(live.accuracy)) ? live.accuracy : null;
  const hasCoords = lat !== null && lng !== null;
  return {
    ...live,
    online: Boolean(live.online) && hasCoords,
    lat: hasCoords ? lat : null,
    lng: hasCoords ? lng : null,
    accuracy: hasCoords ? accuracy : null,
    updatedAt: live.updatedAt || new Date().toISOString()
  };
}

function mapOrderRow(row) {
  return {
    id: row.id,
    projectId: row.project_id,
    projectName: row.project_name,
    fields: Array.isArray(row.fields_json) ? row.fields_json : [],
    live: normalizeLivePayload(row.live_json),
    permissions: row.permissions || {},
    isMulti: Boolean(row.is_multi),
    pageCount: Number(row.page_count) || 1,
    pagesData: Array.isArray(row.pages_data) ? row.pages_data : [],
    customer_photo_url: row.customer_photo_url || row.customerPhotoUrl || null,
    customer_audio_url: row.customer_audio_url || row.customerAudioUrl || null,
    createdAt: row.created_at
  };
}

function getAdminSessionToken() {
  try { return sessionStorage.getItem(ADMIN_SESSION_KEY) || ''; } catch (_) { return ''; }
}
function setAdminSessionToken(token) {
  try {
    if (token) sessionStorage.setItem(ADMIN_SESSION_KEY, token);
    else sessionStorage.removeItem(ADMIN_SESSION_KEY);
  } catch (_) {}
}
async function callAdminFunction(name, body, extraHeaders) {
  const res = await fetch(`${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'apikey': SUPABASE_KEY,
      ...(extraHeaders || {})
    },
    body: JSON.stringify(body || {})
  });
  let data = null;
  try { data = await res.json(); } catch (_) {}
  if (!res.ok) {
    const err = new Error((data && data.error) || `${name} failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function sbClientSafe() {
  try { return getSupabaseClient(); } catch (err) { console.error(err.message); return null; }
}

function readLocalSavageIcons() {
  try {
    const raw = localStorage.getItem(SAVAGE_ICONS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (_) { return []; }
}
function writeLocalSavageIcons(list) {
  try { localStorage.setItem(SAVAGE_ICONS_KEY, JSON.stringify(list)); } catch (_) {}
}

let activeOrdersChannel = null;

window.KAIZEN_DB = {
  client: sbClientSafe(),
  formatError: formatSupabaseError,

  async adminUnlock(pin) {
    const data = await callAdminFunction('admin-pin', { action: 'unlock', pin: String(pin || '') });
    if (data && data.token) setAdminSessionToken(data.token);
    return data;
  },
  async adminChangePin(oldPin, newPin) {
    const token = getAdminSessionToken();
    return callAdminFunction('admin-pin', { action: 'change', old_pin: String(oldPin || ''), new_pin: String(newPin || '') }, { 'x-admin-session': token });
  },
  async adminValidateSession() {
    const token = getAdminSessionToken();
    if (!token) return false;
    try {
      const data = await callAdminFunction('admin-pin', { action: 'validate' }, { 'x-admin-session': token });
      return Boolean(data && data.valid);
    } catch (_) { return false; }
  },
  adminLogout() { setAdminSessionToken(''); },
  getAdminSessionToken,

  async getSavageIcons() {
    const localList = readLocalSavageIcons();
    const client = sbClientSafe();
    if (!client) return localList;
    try {
      const { data, error } = await client.from('savage_icons').select('*').order('created_at', { ascending: false });
      if (error || !Array.isArray(data)) return localList;
      const remoteMapped = data.map(r => ({
        id: String(r.id),
        name: r.name || 'Savage Icon',
        svg: r.svg_code || r.svg || '',
        createdAt: r.created_at || ''
      })).filter(x => x.svg);
      const map = new Map();
      remoteMapped.forEach(x => map.set(x.id, x));
      localList.forEach(x => { if (!map.has(String(x.id))) map.set(String(x.id), x); });
      const merged = Array.from(map.values());
      writeLocalSavageIcons(merged);
      return merged;
    } catch (_) { return localList; }
  },
  async saveSavageIcon(icon) {
    const item = {
      id: String(icon.id || ('sicon_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6))),
      name: String(icon.name || 'Savage Icon'),
      svg: String(icon.svg || ''),
      createdAt: icon.createdAt || new Date().toISOString()
    };
    const next = readLocalSavageIcons().filter(x => String(x.id) !== item.id);
    next.unshift(item);
    writeLocalSavageIcons(next);
    const client = sbClientSafe();
    if (client) {
      try {
        await client.from('savage_icons').upsert({ id: item.id, name: item.name, svg_code: item.svg, created_at: item.createdAt }, { onConflict: 'id' });
      } catch (_) {}
    }
    return item;
  },
  async deleteSavageIcon(id) {
    const targetId = String(id);
    const next = readLocalSavageIcons().filter(x => String(x.id) !== targetId);
    writeLocalSavageIcons(next);
    const client = sbClientSafe();
    if (client) { try { await client.from('savage_icons').delete().eq('id', targetId); } catch (_) {} }
  },

  async saveProject(project) {
    const client = getSupabaseClient();
    const id = String(project.id || ('proj_' + Date.now().toString(36)));
    const payload = {
      id,
      name: project.name || 'Untitled Project',
      data_json: { ...project, id },
      share_url: project.shareUrl || '',
      thumb: project.thumb || '',
      saved_at: project.savedAt || new Date().toISOString()
    };
    const { data, error } = await client.from('projects').upsert(payload, { onConflict: 'id' }).select();
    if (error) throw error;
    return data;
  },

  async getProjects() {
    const client = getSupabaseClient();
    const { data, error } = await client.from('projects').select('*').order('saved_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(row => ({
      ...(row.data_json || {}),
      id: row.id,
      name: row.name,
      shareUrl: row.share_url || row.data_json?.shareUrl || '',
      thumb: row.thumb || row.data_json?.thumb || '',
      savedAt: row.saved_at || row.data_json?.savedAt || new Date().toISOString()
    }));
  },

  async getProjectById(id) {
    if (!id) return null;
    const client = getSupabaseClient();
    const { data, error } = await client.from('projects').select('*').eq('id', String(id)).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      ...(data.data_json || {}),
      id: data.id,
      name: data.name,
      shareUrl: data.share_url || data.data_json?.shareUrl || '',
      thumb: data.thumb || data.data_json?.thumb || '',
      savedAt: data.saved_at || data.data_json?.savedAt
    };
  },

  async deleteProject(id) {
    const token = getAdminSessionToken();
    if (!token) throw new Error('Admin unlock required to delete a project.');
    return callAdminFunction('admin-delete-project', { project_id: String(id) }, { 'x-admin-session': token });
  },

  async submitOrder(order) {
    const client = getSupabaseClient();
    const payload = {
      id: String(order.id || ('ORD-' + Date.now().toString().slice(-6))),
      project_id: String(order.projectId || order.project_id || 'default'),
      project_name: order.projectName || order.project_name || 'Untitled Project',
      fields_json: Array.isArray(order.fields) ? order.fields : [],
      live_json: normalizeLivePayload(order.live),
      permissions: order.permissions || {},
      is_multi: Boolean(order.isMulti ?? order.is_multi),
      page_count: Number(order.pageCount ?? order.page_count) || 1,
      pages_data: Array.isArray(order.pagesData) ? order.pagesData : (Array.isArray(order.pages_data) ? order.pages_data : []),
      customer_photo_url: order.customer_photo_url || order.customerPhotoUrl || null,
      customer_audio_url: order.customer_audio_url || order.customerAudioUrl || null,
      created_at: order.createdAt || new Date().toISOString()
    };
    const { data, error } = await client.from('orders').insert(payload).select();
    if (error) throw error;
    return data;
  },
  async createOrder(order) { return this.submitOrder(order); },

  async updateOrderLocation(orderId, live, permissions) {
    if (!orderId) throw new Error('Order ID is required to update live location.');
    const client = getSupabaseClient();
    const livePayload = normalizeLivePayload(live);
    const update = { live_json: livePayload };
    if (permissions && typeof permissions === 'object') update.permissions = permissions;
    const { data, error } = await client.from('orders').update(update).eq('id', String(orderId)).select();
    if (error) throw error;
    return data;
  },
  async updateOrderLiveLocation(orderId, live, permissions) { return this.updateOrderLocation(orderId, live, permissions); },

  async getOrdersByProject(projectId) {
    const client = getSupabaseClient();
    const { data, error } = await client.from('orders').select('*').eq('project_id', String(projectId)).order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapOrderRow);
  },

  async getAllOrders() {
    const client = getSupabaseClient();
    const { data, error } = await client.from('orders').select('*').order('created_at', { ascending: false });
    if (error) throw error;
    return (data || []).map(mapOrderRow);
  },

  async getOrderMedia(orderId) {
    const client = getSupabaseClient();
    const folder = String(orderId);
    const buckets = [
      { bucket: 'order-photos', kind: 'photo' },
      { bucket: 'order-audio', kind: 'audio' }
    ];
    const results = await Promise.all(buckets.map(async item => {
      const { data, error } = await client.storage.from(item.bucket).list(folder, { limit: 100, sortBy: { column: 'created_at', order: 'asc' } });
      if (error) return [];
      return (data || []).filter(file => file && file.name && !file.name.endsWith('/')).map(file => {
        const path = `${folder}/${file.name}`;
        const { data: publicData } = client.storage.from(item.bucket).getPublicUrl(path);
        return { kind: item.kind, name: file.name, url: publicData.publicUrl };
      });
    }));
    return results.flat();
  },

  async sendPushNotification(payload) {
    const token = getAdminSessionToken();
    if (!token) throw new Error('Admin unlock required to send a push notification.');
    return callAdminFunction('send-push', {
      order_id: String(payload.orderId || payload.order_id || ''),
      title: String(payload.title || ''),
      body: String(payload.body || ''),
      target_link: String(payload.url || payload.target_link || '')
    }, { 'x-admin-session': token });
  },

  subscribeOrders(callback) {
    const client = getSupabaseClient();
    if (activeOrdersChannel) { client.removeChannel(activeOrdersChannel); activeOrdersChannel = null; }
    activeOrdersChannel = client.channel('kaizen-orders-live').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, payload => {
      if (typeof callback === 'function') callback(payload);
    }).subscribe();
    return () => { if (activeOrdersChannel) { client.removeChannel(activeOrdersChannel); activeOrdersChannel = null; } };
  }
};
