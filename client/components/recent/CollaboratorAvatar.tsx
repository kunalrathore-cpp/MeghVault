import type { ActivityPerson } from "./recent-activity.data";
import { useState } from "react";

type CollaboratorAvatarProps = {
  person: ActivityPerson;
  className?: string;
};

const fallbackAvatarByPersonId: Record<string, string> = {
  "person-1": "/assets/avatars/person-1.svg",
  "person-2": "/assets/avatars/person-2.svg",
  "person-3": "/assets/avatars/person-3.svg",
  "person-4": "/assets/avatars/person-4.svg",
};

const defaultFallbackAvatar = "/assets/avatars/person-1.svg";

export function CollaboratorAvatar({ person, className }: CollaboratorAvatarProps) {
  const fallbackAvatar = fallbackAvatarByPersonId[person.id] ?? defaultFallbackAvatar;
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const source = person.avatarUrl && failedSource !== person.avatarUrl ? person.avatarUrl : fallbackAvatar;

  return (
    <span className={className} title={person.name}>
      {failedSource === fallbackAvatar ? <span aria-label={person.name} role="img">{person.name.trim().charAt(0).toLocaleUpperCase() || "?"}</span> : (
        /* Remote profile URLs stay unoptimized so the API may use any host. */
        <img
          alt={person.name}
          decoding="async"
          height={64}
          loading="lazy"
          onError={() => setFailedSource(source)}
          src={source}
          width={64}
        />
      )}
    </span>
  );
}
