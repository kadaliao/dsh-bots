allprojects {
    repositories {
        google()
        mavenCentral()
        // Getui's SDK is published only here; nothing else is looked up in it.
        maven {
            url = uri("https://mvn.getui.com/nexus/content/repositories/releases/")
            content {
                includeGroup("com.getui")
                includeGroup("com.getui.opt")
            }
        }
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
