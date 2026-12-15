import { groupText, scoreText } from './email-templates';
import { waFill, waMessage } from './whatsapp-templates';

// The message text for a captain: the matching WhatsApp template, filled in. The wordings below are only for what no template
// can say (ClashSquad scores, a match without a map) and for messages queued before the templates came in.
export function waText(template: string, d: Record<string, unknown>, captain: string): string | null {
  const m = waMessage(template, d, captain);
  if (m) return waFill(m.name, m.params);
  switch (template) {
    case 'team-registered':
      return `Hi ${captain}, your team ${d.teamName} is registered for ${d.tournament}. Your Team ID is ${d.code}. Please check your email inbox and watch My Team for your registration status.`;
    case 'team-decision':
      return d.status === 'APPROVED'
        ? `Hi ${captain}, your team ${d.teamName} is approved for ${d.tournament}. Your Team ID is ${d.code}${d.slotNo ? ` and your slot number is ${d.slotNo}` : ''}. Please watch My Team for your group and match times.`
        : null;
    case 'stage-group': {
      const t = d.firstMatch ? new Date(String(d.firstMatch)) : null;
      const day = t ? t.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }) : '';
      const time = t ? t.toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' }) : '';
      return `Hi ${captain}, your team is in ${groupText(d.group)} for ${d.tournament} ${d.stage}, slot ${d.slot}. Your first match starts on ${day} at ${time}. Please check in on My Team before each match.`;
    }
    case 'stage-result':
      return String(d.outcome).startsWith('Qualified') || d.outcome === 'Champions'
        ? `Hi ${captain}, ${d.team} finished #${d.rank} in ${d.stage} with ${scoreText(d)}. ${d.outcome}!`
        : `Hi ${captain}, ${d.team} finished #${d.rank} in ${d.stage} with ${scoreText(d)}. Thank you for playing ${d.tournament}.`;
    // WhatsApp-only messages (old site WA_TPL texts).
    case 'match-result':
      return d.rounds != null
        ? `Hi ${captain}, the result for ${d.match} is published. You ${d.won ? 'won' : 'lost'} the game ${d.rounds}–${d.opponentRounds} with ${d.kills} kills. See the full table on the website.`
        : `Hi ${captain}, the result for ${d.match} is published. You placed #${d.place} with ${d.kills} kills for a total of ${d.points} points. See the full table on the website.`;
    case 'match-room':
      return `Hi ${captain}, the Free Fire custom room for ${d.match} is open. Room ID: ${d.roomId}. Room entry: ${d.roomPassword}. Please sit in slot ${d.slot} and be ready before the match starts.`;
    case 'match-reminder':
      return `Hi ${captain}, your next match, ${d.match}, starts today at ${d.time}${d.map ? ` on the ${d.map} map` : ''}. Please check in on My Team now. Room details will be shared before the start.`;
    case 'tournament-reminder':
      return `Hi ${captain}, this is a reminder that ${d.tournament} starts on ${d.when}. Please check in on My Team before your first match and keep your players ready.`;
    case 'complaint-update':
      return `Hi ${captain}, your result complaint${d.match ? ` about ${d.match}` : ''} has been checked. The answer from the organisers: ${d.answer}. Please check My Team for the result.`;
    case 'substitute-update':
      return d.approved
        ? `Hi ${captain}, your substitute request is approved: ${d.comesIn} comes in for ${d.leaves} in ${d.team}.${d.answer ? ` Note from the organisers: ${d.answer}.` : ''} Check My Team for your players.`
        : `Hi ${captain}, your substitute request for ${d.comesIn} (in place of ${d.leaves}) was not approved.${d.answer ? ` Reason: ${d.answer}.` : ''} Check My Team for details.`;
    default:
      return null;
  }
}
