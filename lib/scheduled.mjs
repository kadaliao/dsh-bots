/**
 * What a scheduled run is made of, read from the timeline: its prompt, the tasks it opened, and what bots say to
 * each other about them. A chat leaves it out. A task's own origin does not tell: a scheduled run of a bot linked to a
 * chat app reports there, so its tasks carry that chat as their origin.
 */

const between = (m) => (m.kind === 'dm' || m.kind === 'report') && m.from !== 'user' && m.to !== 'user';
const isPrompt = (m) => m.kind === 'system' && m.from === 'schedule';

/**
 * The ids of the tasks scheduled runs opened, sub-tasks included. The message that opened a task says so
 * (`scheduled`: true or false). One logged before it did counts when the opening bot's latest input was a scheduled
 * prompt, with nothing the person wrote to it still unanswered; when unsure, it does not count and stays in the chat.
 * @param {object[]} log - the timeline, oldest first
 * @param {(id: string) => object | undefined} ticketOf
 */
export function scheduledTasks(log, ticketOf) {
  const out = new Set();
  const opened = new Set();
  const waiting = new Set(); // bots with a message from the person they have not answered
  const running = new Set(); // bots whose latest input is a scheduled prompt
  for (const m of log) {
    if (isPrompt(m)) {
      if (!waiting.has(m.to)) running.add(m.to);
      continue;
    }
    if (m.from === 'user') {
      waiting.add(m.to);
      running.delete(m.to);
      continue;
    }
    if (m.to === 'user') {
      waiting.delete(m.from);
      running.delete(m.from);
      continue;
    }
    if (!between(m)) continue;
    if (m.ticket && !opened.has(m.ticket)) {
      opened.add(m.ticket);
      const t = ticketOf(m.ticket);
      const parent = t?.requester?.ticketId;
      const opening = !m.status && m.added !== true;
      const old = () => t?.origin?.via === 'schedule' || (parent ? out.has(parent) : opening && running.has(m.from));
      if (typeof m.scheduled === 'boolean' ? m.scheduled : old()) out.add(m.ticket);
    }
    running.delete(m.to);
  }
  return out;
}

/** Whether a message is a scheduled run's prompt, or bots talking about its work (`tasks`: scheduledTasks). */
export const isScheduledTraffic = (m, tasks) => isPrompt(m) || (between(m) && (m.ticket ? tasks.has(m.ticket) : m.scheduled === true));
