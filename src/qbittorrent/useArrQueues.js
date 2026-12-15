import { useEffect, useState } from 'react';
import { arrRequest, serviceName } from '../arr/api';

export const queueServices = ['sonarr', 'radarr'];

export default function useArrQueues(revision) {
  const [queues, setQueues] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    const pending = new Set();
    async function load(service) {
      if (pending.has(service)) return;
      pending.add(service);
      try {
        const result = await arrRequest(service, 'queue/torrents', { signal: controller.signal });
        if (!Array.isArray(result.hashes)) throw new Error(`${serviceName(service)} returned an invalid download queue.`);
        if (!controller.signal.aborted) {
          const hashes = new Set(result.hashes);
          setQueues(previous => ({ ...previous, [service]: { hashes, scores: result.scores, imports: result.imports } }));
        }
      } catch (error) {
        if (!controller.signal.aborted) setQueues(previous => ({ ...previous, [service]: { error: error.message } }));
      } finally {
        pending.delete(service);
      }
    }
    const poll = () => queueServices.forEach(load);
    poll();
    const timer = setInterval(poll, 15000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [revision]);
  return queues;
}

export function useTorrentHistoryScores(completedHashes, revision) {
  const [historyScores, setHistoryScores] = useState({});
  useEffect(() => {
    if (!completedHashes) return;
    const controller = new AbortController();
    let pending = false;
    async function poll() {
      if (pending) return;
      pending = true;
      await Promise.allSettled(queueServices.map(async service => {
        const result = await arrRequest(service, `history/torrent-scores?hashes=${completedHashes}`, {
          signal: controller.signal,
          timeoutMs: 40000,
        });
        if (!controller.signal.aborted && result.scores) {
          setHistoryScores(previous => ({
            ...previous,
            [service]: Object.fromEntries(completedHashes.split(',').map(hash => [
              hash,
              Object.hasOwn(result.scores, hash) ? result.scores[hash] : previous[service]?.[hash],
            ])),
          }));
        }
      }));
      pending = false;
    }
    poll();
    const timer = setInterval(poll, 60000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [completedHashes, revision]);
  return historyScores;
}
