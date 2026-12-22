import { Link } from 'react-router'

/** Why a file could not be read, with the way out when it is only locked. */
export function ReadProblem({ error }: { error: string }) {
  return (
    <p role="alert" className="font-sans text-[12.5px] leading-relaxed text-egress">
      {error}.
      {/is password protected/.test(error) && (
        <>
          {' '}
          <Link to="/tools/pdf-decrypt" className="text-foreground underline underline-offset-4">
            Open Decrypt
          </Link>
        </>
      )}
    </p>
  )
}
