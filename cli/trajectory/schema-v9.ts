/** version 9: spend is no longer a failure mode; clear the old cost marks (the tasks stay in the spend list) */
export const SCHEMA_V9: string[] = [
  "UPDATE step SET failure_mode_id = '' WHERE failure_mode_id = 'cost'",
]
