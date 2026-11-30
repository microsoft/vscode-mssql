// Dry-run Container Apps (public UI + internal DAB) + Free Azure SQL Bicep recipe for {{appName}}
targetScope = 'resourceGroup'

@minLength(1)
@maxLength(8)
param workload string = '{{workload}}'
param location string = '{{region}}'
param sqlLocation string = location
param sqlappsVersion string = '{{sqlappsVersion}}'
param databaseName string = '{{databaseName}}'
param sqlAdministratorName string
@minLength(36)
@maxLength(36)
param sqlAdministratorObjectId string
@allowed(['User', 'Group'])
param sqlAdministratorType string = 'User'

var unique = take(uniqueString(resourceGroup().id, workload), 6)
var tags = {
  'sqlapps-version': sqlappsVersion
}

resource runtimeIdentity 'Microsoft.ManagedIdentity/userAssignedIdentities@2024-11-30' = {
  name: 'id-${workload}-${unique}'
  location: location
  tags: tags
}

resource environment 'Microsoft.App/managedEnvironments@2025-01-01' = {
  name: 'env-${workload}-${unique}'
  location: location
  tags: tags
  properties: {
    workloadProfiles: [
      {
        name: 'Consumption'
        workloadProfileType: 'Consumption'
      }
    ]
  }
}

resource sqlServer 'Microsoft.Sql/servers@2023-08-01' = {
  name: 'sql-${workload}-${unique}'
  location: sqlLocation
  tags: tags
  properties: {
    version: '12.0'
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
    administrators: {
      administratorType: 'ActiveDirectory'
      principalType: sqlAdministratorType
      login: sqlAdministratorName
      sid: sqlAdministratorObjectId
      tenantId: tenant().tenantId
      azureADOnlyAuthentication: true
    }
  }
}

resource database 'Microsoft.Sql/servers/databases@2023-08-01' = {
  parent: sqlServer
  name: databaseName
  location: sqlLocation
  tags: tags
  sku: {
    name: 'GP_S_Gen5'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 2
  }
  properties: {
    maxSizeBytes: 34359738368
    minCapacity: json('0.5')
    autoPauseDelay: 60
    useFreeLimit: true
    freeLimitExhaustionBehavior: 'AutoPause'
    requestedBackupStorageRedundancy: 'Local'
  }
}

output sqlServerFqdn string = sqlServer.properties.fullyQualifiedDomainName
output databaseName string = database.name
output environmentId string = environment.id
output runtimeIdentityClientId string = runtimeIdentity.properties.clientId
