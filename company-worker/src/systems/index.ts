import type { CompanyService } from "../../../shared/company-state"
import { customerSystems } from "./business/customer"
import { financeSystems } from "./business/finance"
import { peopleSystems } from "./business/people"
import { developmentSystems } from "./technology/development"
import { platformSystems } from "./technology/platform"

// System-specific behavior can be added alongside each domain catalog as the simulation grows.
export const COMPANY_SYSTEMS: CompanyService[] = [
  ...financeSystems,
  ...peopleSystems,
  ...customerSystems,
  ...developmentSystems,
  ...platformSystems,
]

export function attachCompanySystems<T extends { services: CompanyService[] }>(state: T): T {
  state.services = COMPANY_SYSTEMS.map((service) => ({ ...service }))
  return state
}
