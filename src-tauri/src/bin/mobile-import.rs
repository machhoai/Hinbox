fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() != 3 || !["preview", "apply"].contains(&args[0].as_str()) {
        eprintln!("Usage: mobile-import preview|apply <app-data-directory> <sealed-plan-file>");
        std::process::exit(2);
    }
    match unified_inbox_lib::import_mobile_history(
        std::path::Path::new(&args[1]),
        std::path::Path::new(&args[2]),
        args[0] == "apply",
    ) {
        Ok(result) => println!("{result}"),
        Err(code) => {
            eprintln!("{code}");
            std::process::exit(1);
        }
    }
}
