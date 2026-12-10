import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from './models.js';

let connectionPromise;
function toBaseUsername(user) {
  const source = (user.email ? user.email.split('@')[0] : '') || user.name || 'user';
  const cleaned = source.toLowerCase().replace(/[^a-z0-9_.-]+/g, '_').replace(/^[_.-]+|[_.-]+$/g, '').slice(0, 30);
  return cleaned.length >= 3 ? cleaned : `user_${cleaned || 'note'}`;
}

async function migrateUsersAndIndexes() {
  try {
    const indexes = await User.collection.indexes();
    const emailIdx = indexes.find(idx => idx.name === 'email_1');
    if (emailIdx && !emailIdx.sparse) {
      await User.collection.dropIndex('email_1');
    }
    await User.syncIndexes();
  } catch (error) {
    console.warn('Index sync warning:', error.message);
  }

  const usersToUpdate = await User.find({
    $or: [
      { username: { $exists: false } },
      { username: null },
      { username: '' },
      { status: { $exists: false } }
    ]
  });

  for (const user of usersToUpdate) {
    if (!user.username) {
      const base = toBaseUsername(user);
      let candidate = base;
      let counter = 2;
      while (await User.exists({ username: candidate, _id: { $ne: user._id } })) {
        candidate = `${base.slice(0, 26)}_${counter}`;
        counter += 1;
      }
      user.username = candidate;
    }
    if (!user.status) user.status = 'active';
    await user.save();
  }
}

async function ensureDevelopmentAdmin() {
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!email || !password) return;
  const existing = await User.findOne({ email });
  if (existing) {
    let changed = false;
    if (existing.role !== 'admin') { existing.role = 'admin'; changed = true; }
    if (!existing.status) { existing.status = 'active'; changed = true; }
    if (changed) await existing.save();
    return;
  }
  await User.create({ name: 'Administrator', username: 'admin', email, role: 'admin', status: 'active', passwordHash: await bcrypt.hash(password, 12) });
  console.log(`Development admin account created for ${email}`);
}

export function connectDb() {
  if (mongoose.connection.readyState === 1) {
    console.log('Database Connected');
    return Promise.resolve(mongoose.connection);
  }
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is not configured');
  connectionPromise ||= mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 })
    .then(async connection => {
      console.log('Database Connected');
      await migrateUsersAndIndexes();
      await ensureDevelopmentAdmin();
      return connection;
    })
    .catch(error => {
      connectionPromise = undefined;
      console.error('Database Connection Failed:', error.message);
      throw error;
    });
  return connectionPromise;
}
