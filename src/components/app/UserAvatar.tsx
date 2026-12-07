// The signed-in user's picture, or their first initial when they have none.
import { avatarUrl, type User } from '../../lib/api'

export function UserAvatar({ user, size = 44, className = '' }: { user: Pick<User, 'name' | 'avatar_at'> | null; size?: number; className?: string }) {
  const url = user ? avatarUrl(user) : null
  return (
    <span className={`grid shrink-0 place-items-center overflow-hidden rounded-full border border-note-line bg-note font-semibold text-note-ink ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}>
      {url ? <img src={url} alt="" width={size} height={size} className="size-full object-cover" /> : (user?.name?.[0]?.toUpperCase() ?? 'U')}
    </span>
  )
}
