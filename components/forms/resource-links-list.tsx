import { ExternalLink, Link2 } from "lucide-react";
import { buttonClassName, SectionHeading } from "@/components/ui";

type ResourceLinkListItem = {
  id: number;
  kind: string;
  label: string;
  url: string;
};

function formatResourceHost(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return null;
  }
}

export function ResourceLinksList({
  resources,
}: {
  resources: ResourceLinkListItem[];
}) {
  if (!resources.length) return null;

  return (
    <section aria-label="Resource links" className="space-y-2.5">
      <SectionHeading
        title="Resource links"
        icon={<Link2 aria-hidden="true" size={14} />}
      />
      <ul className="flex flex-wrap gap-2">
        {resources.map((resource) => {
          const host = formatResourceHost(resource.url);
          return (
            <li key={resource.id} className="max-w-full">
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClassName({
                  variant: "secondary",
                  size: "sm",
                  className: "max-w-full",
                })}
              >
                <span className="truncate">{resource.label}</span>
                {host && (
                  <span className="hidden text-xs font-normal text-muted sm:inline">
                    · {host}
                  </span>
                )}
                <ExternalLink
                  aria-hidden="true"
                  size={12}
                  className="shrink-0 opacity-75"
                />
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          );
        })}
      </ul>
      {resources.some((resource) => resource.kind === "signup_sheet") && (
        <p className="text-sm text-muted">
          Signup sheet links are external resources. Cappy Hub signups,
          capacity, and participation remain separate.
        </p>
      )}
    </section>
  );
}
