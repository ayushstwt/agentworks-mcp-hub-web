import { Link } from 'react-router'
import { PageTitle } from './PageTitle'

export function NotFound() {
  return (
    <>
      <PageTitle>Page not found</PageTitle>
      <Link to="/approvals">Go to the approvals</Link>
    </>
  )
}
