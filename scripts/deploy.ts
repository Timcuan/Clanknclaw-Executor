import { execSync } from 'node:child_process'
import chalk from 'chalk'

const VPS_CONFIG = {
  user: 'timcmadeit',
  host: '65.108.144.95',
  port: 2222,
  dir: '~/executor'
}

async function run() {
  console.log(chalk.blue('🚀 Starting Deployment Workflow...'))

  try {
    // 1. Build project (optional but good for typecheck)
    console.log(chalk.yellow('📦 Building project...'))
    execSync('bun run build', { stdio: 'inherit' })

    // 2. RSYNC to VPS
    console.log(chalk.yellow('📤 Syncing files to VPS...'))
    const rsyncCmd = `rsync -avz -e "ssh -p ${VPS_CONFIG.port} -o StrictHostKeyChecking=no" \
      --exclude 'node_modules' \
      --exclude '.git' \
      --exclude 'data' \
      --exclude 'logs' \
      --exclude '.env' \
      --exclude 'user-config.json' \
      . ${VPS_CONFIG.user}@${VPS_CONFIG.host}:${VPS_CONFIG.dir}`
    
    execSync(rsyncCmd, { stdio: 'inherit' })

    // 3. Remote preparation and systemctl restart
    console.log(chalk.yellow('🔄 Preparing environment and restarting executor service on VPS...'))
    const sshCmd = `ssh -p ${VPS_CONFIG.port} -o StrictHostKeyChecking=no ${VPS_CONFIG.user}@${VPS_CONFIG.host} \
      "mkdir -p ${VPS_CONFIG.dir}/logs && \
       cd ${VPS_CONFIG.dir} && \
       /home/${VPS_CONFIG.user}/.bun/bin/bun install && \
       sudo cp ops/systemd/executor.service /etc/systemd/system/executor.service && \
       sudo systemctl daemon-reload && \
       sudo systemctl enable executor && \
       sudo systemctl restart executor"`
    
    execSync(sshCmd, { stdio: 'inherit' })

    console.log(chalk.green('✅ Deployment Successful!'))
  } catch (err) {
    console.error(chalk.red('❌ Deployment Failed:'), err)
    process.exit(1)
  }
}

run()
