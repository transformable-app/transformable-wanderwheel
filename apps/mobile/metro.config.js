const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const projectRoot = __dirname
const monorepoRoot = path.resolve(projectRoot, '../..')

const config = getDefaultConfig(projectRoot)

config.watchFolders = [
  ...(config.watchFolders ?? []),
  projectRoot,
  monorepoRoot,
  path.resolve(monorepoRoot, 'src/lib/wanderwheel'),
  path.resolve(monorepoRoot, 'src/components/Journal'),
  path.resolve(monorepoRoot, 'docs'),
]

config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
]

const defaultResolveRequest = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === 'query-string') {
    const queryStringBase = path.resolve(projectRoot, 'node_modules/query-string/base.js')
    return { type: 'sourceFile', filePath: queryStringBase }
  }
  if (defaultResolveRequest) return defaultResolveRequest(context, moduleName, platform)
  return context.resolveRequest(context, moduleName, platform)
}

module.exports = config
