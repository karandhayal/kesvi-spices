import { Store } from '../models/index.js';

export async function listStores() {
  const rows = await Store.findAll({ where: { is_active: true }, order: [['city', 'ASC'], ['name', 'ASC']] });
  return rows.map((s) => ({
    id: s.id, name: s.name, address: s.address, city: s.city, state: s.state, pincode: s.pincode, phone: s.phone,
    lat: s.lat != null ? Number(s.lat) : null, lng: s.lng != null ? Number(s.lng) : null, mapsUrl: s.maps_url, hours: s.hours,
  }));
}
