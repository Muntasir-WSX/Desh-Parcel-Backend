import { createClient } from 'redis';

const redisClient = createClient({
  username: process.env.REDIS_USERNAME || 'default',
  password: process.env.REDIS_PASSWORD,
  socket: {
    host: process.env.REDIS_HOST,
    port: Number(process.env.REDIS_PORT) || 6379,
  },
});

redisClient.on('error', (err) => console.error(' Redis Client Error:', err));
redisClient.on('connect', () => console.log('Redis Connected Successfully!'));

let connectionPromise: Promise<void> | undefined;

export const connectRedis = async () => {
  if (redisClient.isReady) return;
  if (!connectionPromise) {
    connectionPromise = (async () => {
      await redisClient.connect();
    })().finally(() => {
      connectionPromise = undefined;
    });
  }
  await connectionPromise;
};

export default redisClient;
