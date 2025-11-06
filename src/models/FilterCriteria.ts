/**
 * FilterCriteria model - Represents user-specified filters for selecting transcripts
 */

import { DealStage } from './CallTranscript';

export interface FilterCriteria {
  startDate?: Date;
  endDate?: Date;
  sdrNames?: string[];
  dealStages?: DealStage[];
  callIds?: string[];
}

/**
 * Validate FilterCriteria
 */
export function validateFilterCriteria(criteria: FilterCriteria): boolean {
  // If both dates are specified, startDate must be <= endDate
  if (criteria.startDate && criteria.endDate) {
    if (criteria.startDate > criteria.endDate) {
      return false;
    }
  }

  return true;
}

/**
 * Convert FilterCriteria to Close CRM API query parameters
 */
export function toCloseCRMParams(criteria: FilterCriteria): Record<string, string> {
  const params: Record<string, string> = {};

  if (criteria.startDate) {
    params['date_created__gt'] = criteria.startDate.toISOString();
  }

  if (criteria.endDate) {
    params['date_created__lt'] = criteria.endDate.toISOString();
  }

  // Note: user_id and dealStage filtering will be handled in CloseCRMService
  // after fetching user IDs by name

  return params;
}
