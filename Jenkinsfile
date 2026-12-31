pipeline {
  agent any

  options {
    disableConcurrentBuilds()
    timestamps()
    timeout(time: 25, unit: 'MINUTES')
  }

  environment {
    AWS_REGION     = 'ap-south-1'
    AWS_ACCOUNT_ID = '687259232138'
    ECR_REGISTRY   = '687259232138.dkr.ecr.ap-south-1.amazonaws.com'
    NEXUS_REGISTRY = '10.0.22.61:8082'
    EKS_CLUSTER    = 'blog-eks-cluster'
    K8S_NAMESPACE  = 'blog-app'
    IMAGE_TAG      = "1.0.${env.BUILD_NUMBER}"
    TRIVY_NO_PROGRESS = 'true'
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
        sh 'git log -1 --oneline'
      }
    }

    stage('SonarQube Scan & Quality Gate') {
      steps {
        script {
          def scannerHome = tool 'sonar-scanner'
          withSonarQubeEnv('SonarQube') {
            sh """
              "${scannerHome}/bin/sonar-scanner" \
                -Dsonar.host.url="\$SONAR_HOST_URL" \
                -Dsonar.token="\$SONAR_AUTH_TOKEN" \
                -Dsonar.qualitygate.wait=true \
                -Dsonar.qualitygate.timeout=180
            """
          }
        }
      }
    }

    stage('Build Docker Images') {
      steps {
        sh """
          docker build --platform linux/amd64 \
            -t ${ECR_REGISTRY}/blog-backend:${IMAGE_TAG} \
            -t ${NEXUS_REGISTRY}/blog-backend:${IMAGE_TAG} \
            ./backend

          docker build --platform linux/amd64 \
            -t ${ECR_REGISTRY}/blog-frontend:${IMAGE_TAG} \
            -t ${NEXUS_REGISTRY}/blog-frontend:${IMAGE_TAG} \
            ./frontend
        """
      }
    }

    stage('Trivy Image Scan') {
      steps {
        sh """
          mkdir -p trivy-reports
          trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 0 \
            -f table -o trivy-reports/backend-trivy.txt \
            ${ECR_REGISTRY}/blog-backend:${IMAGE_TAG}
          trivy image --severity HIGH,CRITICAL --ignore-unfixed --exit-code 0 \
            -f table -o trivy-reports/frontend-trivy.txt \
            ${ECR_REGISTRY}/blog-frontend:${IMAGE_TAG}

          echo "=== BACKEND TRIVY REPORT ==="
          cat trivy-reports/backend-trivy.txt
          echo "=== FRONTEND TRIVY REPORT ==="
          cat trivy-reports/frontend-trivy.txt
        """
      }
      post {
        always {
          archiveArtifacts artifacts: 'trivy-reports/*.txt', allowEmptyArchive: true
        }
      }
    }

    stage('Push to Nexus & ECR') {
      steps {
        withCredentials([usernamePassword(
          credentialsId: 'nexus-ci-creds',
          usernameVariable: 'NEXUS_USER',
          passwordVariable: 'NEXUS_PASS'
        )]) {
          sh """
            set -euo pipefail
            echo "\$NEXUS_PASS" | docker login ${NEXUS_REGISTRY} -u "\$NEXUS_USER" --password-stdin
            docker push ${NEXUS_REGISTRY}/blog-backend:${IMAGE_TAG}
            docker push ${NEXUS_REGISTRY}/blog-frontend:${IMAGE_TAG}

            aws ecr get-login-password --region ${AWS_REGION} \
              | docker login --username AWS --password-stdin ${ECR_REGISTRY}
            docker push ${ECR_REGISTRY}/blog-backend:${IMAGE_TAG}
            docker push ${ECR_REGISTRY}/blog-frontend:${IMAGE_TAG}
          """
        }
      }
    }

    stage('Deploy to EKS') {
      steps {
        sh """
          set -euo pipefail
          sed "s|blog-backend:1.0.0|blog-backend:${IMAGE_TAG}|g" infra/k8s/03-backend.yaml \
            | kubectl apply -n ${K8S_NAMESPACE} -f -
          sed "s|blog-frontend:1.0.0|blog-frontend:${IMAGE_TAG}|g" infra/k8s/04-frontend.yaml \
            | kubectl apply -n ${K8S_NAMESPACE} -f -
          kubectl apply -n ${K8S_NAMESPACE} -f infra/k8s/05-ingress.yaml

          kubectl rollout status deployment/blog-backend -n ${K8S_NAMESPACE} --timeout=180s
          kubectl rollout status deployment/blog-frontend -n ${K8S_NAMESPACE} --timeout=180s
        """
      }
    }

    stage('Deployment Validation') {
      steps {
        sh """
          set -euo pipefail
          kubectl get pods,svc,ingress -n ${K8S_NAMESPACE}

          ALB_HOST=""
          for i in \$(seq 1 24); do
            ALB_HOST=\$(kubectl get ingress blog-ingress -n ${K8S_NAMESPACE} -o jsonpath='{.status.loadBalancer.ingress[0].hostname}' 2>/dev/null || true)
            if [ -n "\$ALB_HOST" ]; then
              break
            fi
            echo "Waiting for ALB hostname (\$i/24)..."
            sleep 10
          done

          test -n "\$ALB_HOST"
          echo "ALB DNS: http://\$ALB_HOST"

          for i in \$(seq 1 20); do
            CODE=\$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "http://\$ALB_HOST/healthz" || echo "000")
            echo "Healthz attempt \$i/20 -> HTTP \$CODE"
            if [ "\$CODE" = "200" ]; then
              echo "Application is healthy at http://\$ALB_HOST"
              exit 0
            fi
            sleep 10
          done
          exit 1
        """
      }
    }
  }

  post {
    always {
      sh """
        docker logout ${NEXUS_REGISTRY} >/dev/null 2>&1 || true
        docker logout ${ECR_REGISTRY} >/dev/null 2>&1 || true
      """
    }
  }
}
