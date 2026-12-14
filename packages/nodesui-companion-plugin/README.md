# NodesUI Payload Companion Plugin

Payload sites must install this companion plugin before NodesUI can generate remote CMS drafts for them. The plugin exposes a sanitized schema profile endpoint that NodesUI uses to validate generated page documents, blocks, fields, and media requests before making remote Payload API writes.

## Endpoint

By default, the plugin exposes:

```txt
GET /api/nodesui/schema-profile
```

NodesUI calls this endpoint with Payload API key auth:

```txt
Authorization: users API-Key <target-site-api-key>
```

The endpoint returns generation-safe metadata only. It does not expose secrets, access-control functions, server config, or private runtime values.

## Options

```ts
type NodesUICompanionPluginOptions = {
  endpointPath?: string
  pluginVersion?: string
  urlTemplates?: {
    admin?: string
    preview?: string
  }
  writableCollections?: string[]
}
```

- `endpointPath` defaults to `/nodesui/schema-profile`.
- `pluginVersion` defaults to the package version.
- `urlTemplates.admin` and `urlTemplates.preview` can use `{collection}`, `{id}`, `{versionID}`, `{locale}`, and `{tenant}` tokens.
- `writableCollections` defaults to `['pages', 'media']`.
