{{/*
Expand the name of the chart.
*/}}
{{- define "qbrix.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "qbrix.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "qbrix.labels" -}}
helm.sh/chart: {{ include "qbrix.chart" . }}
{{ include "qbrix.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: qbrix
{{- end }}

{{/*
Selector labels
*/}}
{{- define "qbrix.selectorLabels" -}}
app.kubernetes.io/name: {{ include "qbrix.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Secret names. Keyed on .Release.Name, like the in-cluster infra services:
subcharts resolve these same names locally, and a fullname would expand
.Chart.Name to the subchart, so this is the only spelling both sides agree on.
*/}}
{{- define "qbrix.postgresSecretName" -}}
{{- if .Values.global.postgres.existingSecret }}
{{- .Values.global.postgres.existingSecret }}
{{- else }}
{{- printf "%s-postgres" .Release.Name }}
{{- end }}
{{- end }}

{{- define "qbrix.redisSecretName" -}}
{{- if .Values.global.redis.existingSecret }}
{{- .Values.global.redis.existingSecret }}
{{- else }}
{{- printf "%s-redis" .Release.Name }}
{{- end }}
{{- end }}

{{- define "qbrix.clickhouseSecretName" -}}
{{- if .Values.global.clickhouse.existingSecret }}
{{- .Values.global.clickhouse.existingSecret }}
{{- else }}
{{- printf "%s-clickhouse" .Release.Name }}
{{- end }}
{{- end }}

{{/*
Whether a store takes a password: one was given, or it is the in-cluster one
(an empty host), whose password the chart generates. Non-empty means yes.
Usage: include "qbrix.store.auth" (dict "ctx" . "store" "redis")
*/}}
{{- define "qbrix.store.auth" -}}
{{- $store := index .ctx.Values.global .store }}
{{- if or $store.password $store.existingSecret (not $store.host) }}true{{ end }}
{{- end }}

{{/*
A generated secret value that survives upgrades: the value already stored under
key in the named secret, else a fresh random one. lookup returns nothing under
helm template, so render-only tools get a new value on every render.
Usage: include "qbrix.persistentSecretValue" (dict "ctx" . "name" $name "key" "password")
*/}}
{{- define "qbrix.persistentSecretValue" -}}
{{- $existing := lookup "v1" "Secret" .ctx.Release.Namespace .name }}
{{- if and $existing $existing.data (hasKey $existing.data .key) }}
{{- index $existing.data .key | b64dec }}
{{- else }}
{{- randAlphaNum 32 }}
{{- end }}
{{- end }}

{{/*
Image pull secrets
*/}}
{{- define "qbrix.imagePullSecrets" -}}
{{- with .Values.global.imagePullSecrets }}
imagePullSecrets:
{{- toYaml . | nindent 2 }}
{{- end }}
{{- end }}
{{/*
TLS and ACL settings for managed stores, as env entries. Nothing is emitted for
a store left at its defaults, so the in-cluster install renders as before.
prefix is the service's env prefix ("PROXY_"), empty for the migrate job, which
reads qbrixstore's own POSTGRES_* names.
Usage: include "qbrix.store.env" (dict "ctx" . "prefix" "PROXY_" "stores" (list "postgres" "redis" "clickhouse"))
*/}}
{{- define "qbrix.store.env" -}}
{{- $g := .ctx.Values.global -}}
{{- $p := .prefix -}}
{{- range $store := .stores }}
{{- if eq $store "postgres" }}
{{- with $g.postgres.sslmode }}
- name: {{ $p }}POSTGRES_SSLMODE
  value: {{ . | quote }}
{{- end }}
{{- $ca := $g.postgres.sslCa | default dict }}
{{- if or $ca.existingSecret $ca.existingConfigMap }}
- name: {{ $p }}POSTGRES_SSL_CA_FILE
  value: /etc/qbrix/tls/postgres/ca.pem
{{- end }}
{{- end }}
{{- if eq $store "redis" }}
{{- with $g.redis.username }}
- name: {{ $p }}REDIS_USERNAME
  value: {{ . | quote }}
{{- end }}
{{- if $g.redis.ssl }}
- name: {{ $p }}REDIS_SSL
  value: "true"
{{- if eq (toString $g.redis.sslVerify) "false" }}
- name: {{ $p }}REDIS_SSL_VERIFY
  value: "false"
{{- end }}
{{- end }}
{{- $ca := $g.redis.sslCa | default dict }}
{{- if or $ca.existingSecret $ca.existingConfigMap }}
- name: {{ $p }}REDIS_SSL_CA_FILE
  value: /etc/qbrix/tls/redis/ca.pem
{{- end }}
{{- end }}
{{- if eq $store "clickhouse" }}
{{- if $g.clickhouse.secure }}
- name: {{ $p }}CLICKHOUSE_SECURE
  value: "true"
{{- if eq (toString $g.clickhouse.verify) "false" }}
- name: {{ $p }}CLICKHOUSE_VERIFY
  value: "false"
{{- end }}
{{- end }}
{{- $ca := $g.clickhouse.sslCa | default dict }}
{{- if or $ca.existingSecret $ca.existingConfigMap }}
- name: {{ $p }}CLICKHOUSE_CA_CERT
  value: /etc/qbrix/tls/clickhouse/ca.pem
{{- end }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Volumes and mounts for the CA files named under global.<store>.sslCa. Each CA
lands at /etc/qbrix/tls/<store>/ca.pem, the path qbrix.store.env points at.
Usage: include "qbrix.store.volumes" (dict "ctx" . "stores" (list "redis"))
*/}}
{{- define "qbrix.store.volumes" -}}
{{- $g := .ctx.Values.global -}}
{{- range $store := .stores }}
{{- $ca := (index $g $store).sslCa | default dict }}
{{- if or $ca.existingSecret $ca.existingConfigMap }}
- name: tls-{{ $store }}
  {{- if $ca.existingSecret }}
  secret:
    secretName: {{ $ca.existingSecret }}
    items:
      - key: {{ $ca.key }}
        path: ca.pem
  {{- else }}
  configMap:
    name: {{ $ca.existingConfigMap }}
    items:
      - key: {{ $ca.key }}
        path: ca.pem
  {{- end }}
{{- end }}
{{- end }}
{{- end }}

{{- define "qbrix.store.mounts" -}}
{{- $g := .ctx.Values.global -}}
{{- range $store := .stores }}
{{- $ca := (index $g $store).sslCa | default dict }}
{{- if or $ca.existingSecret $ca.existingConfigMap }}
- name: tls-{{ $store }}
  mountPath: /etc/qbrix/tls/{{ $store }}
  readOnly: true
{{- end }}
{{- end }}
{{- end }}
