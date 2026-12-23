---
title: ADO.NET
status: done
---

# ADO.NET

> [!summary] Tóm tắt 30 giây
> - ADO.NET là tầng truy cập dữ liệu nền; EF Core và Dapper đều xây trên nó.
> - Bộ ba: **Connection** → **Command** → **DataReader**.
> - **Luôn dùng tham số**, luôn `using` connection (đóng = trả về pool).
> - `DataSet` / `DataAdapter` là mô hình ngắt kết nối, chủ yếu gặp ở code cũ.

## Mục lục

- [1. Kiến trúc](#1-kiến-trúc)
- [2. Connection](#2-connection)
- [3. Command và tham số](#3-command-và-tham-số)
- [4. Đọc dữ liệu](#4-đọc-dữ-liệu)
- [5. Transaction](#5-transaction)
- [6. DataSet và DataAdapter](#6-dataset-và-dataadapter)
- [7. Dapper](#7-dapper)
- [8. Lỗi thường gặp](#8-lỗi-thường-gặp)
- [9. Câu hỏi phỏng vấn](#9-câu-hỏi-phỏng-vấn)

## 1. Kiến trúc

```mermaid
flowchart LR
    App --> P["Provider<br/>Connection, Command, DataReader"]
    P --> DB[(Database)]
    App --> DS["DataSet / DataTable<br/>(trong bộ nhớ)"]
    DS <--> A["DataAdapter"] <--> DB
```

| Database | Provider |
|---|---|
| SQL Server | `Microsoft.Data.SqlClient` (`System.Data.SqlClient` cũ, không phát triển nữa) |
| PostgreSQL | `Npgsql` |
| MySQL | `MySqlConnector`, `MySql.Data` |
| SQLite | `Microsoft.Data.Sqlite` |

Các lớp đều kế thừa `DbConnection`, `DbCommand`, `DbDataReader` nên cách dùng giống nhau.

## 2. Connection

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
using Microsoft.Data.SqlClient;

var builder = new SqlConnectionStringBuilder
{
    DataSource = "localhost",
    InitialCatalog = "Shop",
    IntegratedSecurity = true,
    TrustServerCertificate = true,     // chỉ cho máy dev
};

await using var connection = new SqlConnection(builder.ConnectionString);
connection.StateChange += (_, e) => Console.WriteLine($"{e.OriginalState} -> {e.CurrentState}");
await connection.OpenAsync();          // Closed -> Open
```

- Connection string để trong cấu hình hoặc secret, không viết cứng.
- **Connection pooling** bật sẵn: `Close`/`Dispose` trả kết nối về pool, không đóng thật. Mở muộn, đóng sớm.
- Quên dispose làm cạn pool → timeout khi lấy kết nối.

## 3. Command và tham số

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
await using var command = connection.CreateCommand();
command.CommandText = "SELECT Id, Name, Price FROM Products WHERE Price >= @min AND Name LIKE @name";
command.Parameters.Add("@min", SqlDbType.Decimal).Value = 100m;
command.Parameters.Add("@name", SqlDbType.NVarChar, 100).Value = "%bàn%";
command.CommandTimeout = 30;
```

❌ Nối chuỗi là **SQL injection**:

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
command.CommandText = "SELECT * FROM Users WHERE Name = '" + name + "'";
// name = "' OR 1=1 --"  → trả toàn bộ bảng
```

`AddWithValue` tiện nhưng suy kiểu từ giá trị (ví dụ `nvarchar` cho cột `varchar`), làm mất index; khai báo `SqlDbType` rõ ràng. Giá trị null truyền `DBNull.Value`.

| Method | Dùng cho |
|---|---|
| `ExecuteReaderAsync` | Nhiều dòng |
| `ExecuteScalarAsync` | Một giá trị |
| `ExecuteNonQueryAsync` | `INSERT`/`UPDATE`/`DELETE`, trả số dòng ảnh hưởng |
| `ExecuteXmlReaderAsync` | Kết quả XML |

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
command.CommandText = "INSERT INTO Products(Name, Price) OUTPUT INSERTED.Id VALUES(@n, @p)";
var newId = (int)(await command.ExecuteScalarAsync())!;
```

Stored procedure:

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
command.CommandType = CommandType.StoredProcedure;
command.CommandText = "dbo.GetProductsByCategory";
command.Parameters.Add("@CategoryId", SqlDbType.Int).Value = 1;
```

## 4. Đọc dữ liệu

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
await using var reader = await command.ExecuteReaderAsync();
Console.WriteLine(reader.HasRows);

var nameIndex = reader.GetOrdinal("Name");
while (await reader.ReadAsync())
{
    var id = reader.GetInt32(0);
    var name = reader.IsDBNull(nameIndex) ? null : reader.GetString(nameIndex);
    var price = reader.GetDecimal(2);
}
```

Reader đọc **tiến một chiều**, giữ kết nối trong lúc đọc. Nạp nhanh vào bảng: `var table = new DataTable(); table.Load(reader);`. Nhiều tập kết quả: `await reader.NextResultAsync()`.

## 5. Transaction

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
await using var tx = (SqlTransaction)await connection.BeginTransactionAsync();
try
{
    await using var cmd = connection.CreateCommand();
    cmd.Transaction = tx;                 // bắt buộc gán
    cmd.CommandText = "UPDATE Accounts SET Balance = Balance - @a WHERE Id = @id";
    cmd.Parameters.Add("@a", SqlDbType.Decimal).Value = 100m;
    cmd.Parameters.Add("@id", SqlDbType.Int).Value = 1;
    await cmd.ExecuteNonQueryAsync();

    await tx.CommitAsync();
}
catch
{
    await tx.RollbackAsync();
    throw;
}
```

Ghi số lượng lớn: `SqlBulkCopy`.

## 6. DataSet và DataAdapter

`DataSet` là database thu nhỏ trong bộ nhớ: nhiều `DataTable`, quan hệ, ràng buộc. `DataAdapter` đổ dữ liệu vào và đẩy thay đổi ra.

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
var adapter = new SqlDataAdapter("SELECT Id, Name FROM Categories", connection);

adapter.UpdateCommand = new SqlCommand(
    "UPDATE Categories SET Name = @name WHERE Id = @id", connection);
adapter.UpdateCommand.Parameters.Add("@name", SqlDbType.NVarChar, 100, "Name");  // SourceColumn
var idParam = adapter.UpdateCommand.Parameters.Add("@id", SqlDbType.Int, 0, "Id");
idParam.SourceVersion = DataRowVersion.Original;                                 // giá trị trước khi sửa

adapter.TableMappings.Add("Table", "Categories");

var set = new DataSet();
adapter.Fill(set);                                   // SELECT
set.Tables["Categories"]!.Rows[0]["Name"] = "Mới";   // sửa trong bộ nhớ
adapter.Update(set);                                 // chạy Insert/Update/DeleteCommand tương ứng
```

Mỗi `DataRow` có `RowState` (`Added`, `Modified`, `Deleted`, `Unchanged`) để adapter chọn lệnh. Code mới hiếm khi cần: thiếu type safety và nặng.

## 7. Dapper

Micro-ORM: bạn viết SQL, nó map kết quả.

```csharp
// Đoạn trích: lược using, connection/command và type liên quan.
var products = await connection.QueryAsync<Product>(
    "SELECT Id, Name, Price FROM Products WHERE CategoryId = @categoryId",
    new { categoryId = 1 });

var affected = await connection.ExecuteAsync(
    "DELETE FROM Products WHERE Id = @id", new { id = 5 });
```

| | ADO.NET | Dapper | EF Core |
|---|---|---|---|
| Viết SQL | Tay | Tay | LINQ (hoặc SQL) |
| Map object | Tay | Tự động | Tự động |
| Tracking, migration | Không | Không | Có |
| Kiểm soát, tốc độ | Cao nhất | Gần ADO.NET | Đủ tốt cho đa số |

## 8. Lỗi thường gặp

- ❌ Nối chuỗi SQL.
- ❌ Không `using` connection, reader.
- ❌ Giữ một connection static dùng chung: không thread safe.
- ❌ Quên gán `cmd.Transaction`.
- ❌ `GetString` trên cột NULL mà không `IsDBNull`.

## 9. Câu hỏi phỏng vấn

> [!question]- DataReader và DataSet?
> Reader: kết nối mở, tiến một chiều, nhẹ. DataSet: ngắt kết nối, giữ trong bộ nhớ, sửa được.

> [!question]- Connection pooling?
> Tái sử dụng kết nối vật lý theo connection string; `Dispose` trả về pool.

> [!question]- Vì sao tham số chống được injection?
> Giá trị gửi tách khỏi câu lệnh, không được phân tích thành SQL.

## Tham khảo

- [ADO.NET](https://learn.microsoft.com/en-us/dotnet/framework/data/adonet/ado-net-overview)
- [Microsoft.Data.SqlClient](https://learn.microsoft.com/en-us/sql/connect/ado-net/microsoft-ado-net-sql-server)
- [Connection pooling](https://learn.microsoft.com/en-us/sql/connect/ado-net/sql-server-connection-pooling)
- [Dapper](https://github.com/DapperLib/Dapper)

---

[← EF Core truy vấn](27-efcore-querying-saving.md) · [Lịch sử phiên bản →](29-csharp-versions.md)
